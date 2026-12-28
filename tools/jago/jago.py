"""Mencatat transaksi dari email pemberitahuan Bank Jago ke DIFI (ezBookkeeping).

Jumlah, waktu, dan nama toko dibaca langsung dari email. AI hanya dipakai untuk memilih kategori.
Pemakaian: python jago.py [--coba | --terus]
  --coba   hanya menampilkan rencana tanpa mencatat apa pun
  --terus  memeriksa email setiap 5 menit, dan mengirim pengingat cicilan sekali sehari kalau "remind_to" diisi
"""
import calendar
import email
import email.policy
import imaplib
import json
import os
import re
import smtplib
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr, parseaddr, parsedate_to_datetime
from html.parser import HTMLParser

import surat

WIB = timezone(timedelta(hours=7))
FOLDER = os.path.dirname(os.path.abspath(__file__))
SENDER = 'noreply@jago.com'
PAYMENT_DAYS = 20  # pembayaran yang jauh sebelum jatuh tempo bukan untuk tagihan itu
TAG_AUTO = 'Otomatis'
TAG_CHECK = 'Perlu dicek'
INCOME, EXPENSE, TRANSFER = 2, 3, 4
DEBT_ACCOUNT = 5
MONTHS = {name: i + 1 for i, name in enumerate(
    'January February March April May June July August September October November December'.split())}


# ---------------------------------------------------------------- membaca email

class _Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        self.skip += tag in ('style', 'script', 'title')
        self.parts.append(' ')

    def handle_endtag(self, tag):
        self.skip -= tag in ('style', 'script', 'title')
        self.parts.append(' ')

    def handle_data(self, data):
        if self.skip <= 0:
            self.parts.append(data)


def get_text(message):
    body = message.get_body(preferencelist=('html', 'plain'))
    text = body.get_content() if body else ''
    if body and body.get_content_type() == 'text/html':
        parser = _Text()
        parser.feed(text)
        text = ''.join(parser.parts)
    return re.sub(r'[\s|\u200c\u00a0]+', ' ', text).strip()


def is_from_jago(message):
    """Alamat pengirim mudah dipalsukan, jadi tanda tangan DKIM yang sudah diperiksa Gmail juga harus cocok."""
    if parseaddr(str(message.get('From', '')))[1].lower() != SENDER:
        return False
    results = message.get_all('Authentication-Results') or []
    # Hanya header paling atas yang dibuat Gmail sendiri, yang di bawahnya bisa ditulis pengirim
    first = re.sub(r'\s+', ' ', str(results[0])) if results else ''
    return first.startswith('mx.google.com;') and bool(re.search(r'dkim=pass[^;]*header\.i=@(?:[\w-]+\.)*jago\.com\b', first))


def _amount(text):
    return int(text.replace('.', ''))


def _date(text):
    m = re.fullmatch(r'(\d{1,2}) (\w+) (\d{4}),? (\d{2}):(\d{2})', text)
    return datetime(int(m[3]), MONTHS[m[2]], int(m[1]), int(m[4]), int(m[5]), tzinfo=WIB)


def parse(message):
    """Mengembalikan isi transaksi, None untuk email yang bukan transaksi, atau kind='unknown' kalau formatnya berubah."""
    subject, text = str(message.get('Subject', '')), get_text(message)
    sent = parsedate_to_datetime(str(message['Date'])).astimezone(WIB)
    amount = r'Rp ?([\d.]*\d)'
    unknown = {'kind': 'unknown', 'time': sent, 'subject': subject}

    if 'made a payment' in subject:
        m = re.search(rf'From (\d+) To (.+?)(?: (\d{{10,}}))? Amount {amount} Transaction Date (\d{{1,2}} \w+ \d{{4}},? \d{{2}}:\d{{2}}) WIB', text)
        if not m or not re.search(r'Transaction Status Successful', text):
            return unknown
        return {'kind': 'payment', 'pocket': m[1], 'merchant': m[2].strip(), 'amount': _amount(m[4]), 'time': _date(m[5])}

    patterns = (
        ('debit card', 'card', rf'made a transaction of {amount} using your Jago debit card', ('amount',)),
        ('has been reversed', 'reversal', rf'outgoing transfer of {amount} to (.+?) has been reversed', ('amount', 'merchant')),
        ('moved between your Pockets', 'move', rf'{amount} has been moved from your (.+?) Pocket to your (.+?) Pocket\.', ('amount', 'source', 'target')),
        ('insufficient funds fee', 'fee', rf'charged a fee of (?:Rp )?{amount} because .+? transactions at (.+?) ?\. You can', ('amount', 'merchant')),
        ('money from GoPay', 'gopay', rf'has received {amount} from a GoPay account', ('amount',)),
    )
    for key, kind, pattern, names in patterns:
        if key in subject and (kind != 'card' or 'made a transaction' in subject):
            m = re.search(pattern, text)
            if not m:
                return unknown
            values = dict(zip(names, m.groups()))
            values['amount'] = _amount(values['amount'])
            return {'kind': kind, 'time': sent, **values}

    if 'received some money' in subject:
        return {'kind': 'incoming', 'time': sent}
    return None


# ---------------------------------------------------------------- DIFI

class Rejected(RuntimeError):
    """DIFI menolak permintaannya, jadi mencoba lagi tidak akan membantu."""


class Difi:
    retry_wait = 1
    ai_failed = False
    default_account = 'Main Pocket'

    def __init__(self, base, token):
        self.base, self.token = base.rstrip('/'), token

    def call(self, path, body=None, timeout=60):
        request = urllib.request.Request(f'{self.base}/api/v1/{path}', json.dumps(body).encode() if body is not None else None, {
            'Authorization': f'Bearer {self.token}', 'Content-Type': 'application/json',
            'X-Timezone-Offset': '420', 'X-Timezone-Name': 'Asia/Jakarta'})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                data = json.load(response)
        except urllib.error.HTTPError as error:
            kind = Rejected if error.code == 400 else RuntimeError
            raise kind(f'{path}: {error.code} {error.read().decode(errors="replace")[:200]}') from None
        if not data.get('success'):
            raise RuntimeError(f'{path}: {data}')
        return data['result']

    def load(self, default_account):
        self.accounts, self.pockets, self.debts, self.default_account = {}, {}, set(), default_account
        for account in self.call('accounts/list.json'):
            items = {item['name']: item['id'] for item in account.get('subAccounts') or [account]}
            self.accounts.update(items)
            if account['category'] == DEBT_ACCOUNT:
                self.debts.update(items.values())
            if default_account in items:
                self.pockets = items
        self.categories = {}
        for items in self.call('transaction/categories/list.json').values():
            for category in items:
                for sub in category.get('subCategories') or []:
                    # Kategori hutang baru bukan belanja, jadi tidak boleh dipakai untuk pembayaran
                    if not sub.get('hidden') and 'tipe=hutang' not in sub.get('comment', '').replace(' ', '').lower():
                        self.categories[sub['type'], sub['name']] = sub['id']
        self.tags = {tag['name']: tag['id'] for tag in self.call('transaction/tags/list.json')}

    def templates(self):
        return self.call('transaction/templates/list.json?template_type=1') or []

    def set_bill_paid(self, template):
        keys = ('id', 'name', 'type', 'categoryId', 'sourceAccountId', 'destinationAccountId', 'sourceAmount', 'destinationAmount', 'hideAmount', 'tagIds')
        self.call('transaction/templates/modify.json', {**{key: template[key] for key in keys if key in template}, 'comment': next_bill(template['comment'])})

    def tag_ids(self, check):
        names = [TAG_AUTO] + ([TAG_CHECK] if check else [])
        for name in names:
            if name not in self.tags:
                self.tags[name] = self.call('transaction/tags/add.json', {'groupId': '0', 'name': name})['id']
        return [self.tags[name] for name in names]

    def between(self, start, end):
        query = urllib.parse.urlencode({'start_time': int(start.timestamp()), 'end_time': int(end.timestamp())})
        return self.call(f'transactions/list/all.json?{query}') or []

    def ask_ai(self, text):
        """Gemini gratis kadang sibuk, jadi dicoba sampai tiga kali. Mengembalikan {} kalau tetap gagal."""
        for wait in (3, 8, 0):
            try:
                return self.call('llm/transactions/recognize_text.json', {'text': text})
            except (RuntimeError, OSError):
                time.sleep(wait * self.retry_wait)
        return {}

    def expense_category(self, merchant, amount):
        """Kategori terakhir yang dipakai untuk toko ini, supaya koreksi pengguna diingat. Kalau belum ada, tanya AI."""
        query = urllib.parse.urlencode({'type': EXPENSE, 'keyword': merchant, 'count': 5, 'page': 1, 'max_time': 0, 'min_time': 0})
        valid = {id for (kind, _), id in self.categories.items() if kind == 2}
        for item in self.call(f'transactions/list.json?{query}').get('items') or []:
            if merchant.lower() in item.get('comment', '').lower() and item.get('categoryId') in valid:
                return item['categoryId'], False
        result = self.ask_ai(f'bayar di {merchant} {amount}')
        if result.get('type') == EXPENSE and result.get('categoryId') in valid:
            return result['categoryId'], False
        return self.categories.get((2, 'Lain-lain')) or min(valid), True


    def guess_pocket(self, name):
        """Mencari rekening Jago yang artinya sama, misalnya "My Emergency Fund" dan "Dana darurat"."""
        result = self.ask_ai(f'transfer 1000 dari {self.default_account} ke "{name}". Nama itu mungkin bahasa Inggris atau sebutan lain '
                             'dari salah satu nama rekening di daftar, pilih yang artinya sama')
        self.ai_failed = not result
        return next((id for id in self.pockets.values() if id == result.get('destinationAccountId')), None)


# ---------------------------------------------------------------- mencatat

def find_pocket(key, name, difi, state, config):
    """Mengembalikan rekening untuk nama atau nomor pocket, dan apakah hasilnya masih berupa tebakan."""
    learned = state.setdefault('learned', {}).get(key)
    if learned:
        # Kalau pengguna memindahkan catatan terakhirnya ke rekening lain, pilihan itu yang dipakai
        when = datetime.fromtimestamp(learned['time'], WIB)
        for item in difi.between(when - timedelta(days=1), when + timedelta(days=1)):
            if item['id'] == learned['id'] and item.get(learned['field']) in difi.pockets.values():
                learned['account'] = item[learned['field']]
        if learned['account'] in difi.pockets.values():
            return learned['account'], False
    if name is None:
        return difi.accounts[config['default_account']], False
    if name in difi.pockets:
        return difi.pockets[name], False
    return difi.guess_pocket(name) or difi.pockets.get(config['other_pocket']) or difi.accounts[config['default_account']], True

def process(item, difi, state, config, dry):
    """Mencatat satu transaksi dan mengembalikan keterangannya."""
    kind, amount, when = item['kind'], item.get('amount', 0), item['time']
    label = f"{when:%d/%m %H:%M} Rp{amount:,}".replace(',', '.')

    if kind == 'unknown':
        return f"PERLU DILIHAT: format email berubah, \"{item['subject']}\""
    if kind == 'incoming':
        return f'PERLU DICATAT SENDIRI: ada uang masuk {when:%d/%m %H:%M}, email Jago tidak menyebut jumlahnya'

    if kind == 'reversal':
        limit = (when - timedelta(days=14)).timestamp()
        for record in reversed(state['records']):
            if record['kind'] in ('card', 'payment') and record['amount'] == amount and limit <= record['time'] <= when.timestamp() + 60:
                if not dry:
                    current = {t['id']: t for t in difi.between(datetime.fromtimestamp(record['time'], WIB) - timedelta(hours=1), datetime.fromtimestamp(record['time'], WIB) + timedelta(hours=1))}
                    # Catatan yang sudah dihapus atau diubah jumlahnya oleh pengguna tidak disentuh
                    if current.get(record['id'], {}).get('sourceAmount') == amount * 100:
                        difi.call('transactions/delete.json', {'id': record['id']})
                    state['records'].remove(record)
                return f'{label} dibatalkan, catatan otomatisnya dihapus'
        return f'{label} dibatalkan, tidak ada catatan otomatis yang cocok'

    check, destination = False, None
    if kind == 'move':
        account, guess_source = find_pocket('nama ' + item['source'], item['source'], difi, state, config)
        destination, guess_target = find_pocket('nama ' + item['target'], item['target'], difi, state, config)
        if account == destination:
            return f"PERLU DICATAT SENDIRI: {label} pindah dari {item['source']} ke {item['target']}, di DIFI keduanya rekening yang sama"
        type_, check = TRANSFER, guess_source or guess_target
        # Hasil darurat saat AI mati tidak diingat, supaya email berikutnya ditanyakan lagi
        learn = {} if check and difi.ai_failed else {'nama ' + item['source']: 'sourceAccountId', 'nama ' + item['target']: 'destinationAccountId'}
        category, comment = difi.categories[3, config['move_category']], f"{item['source']} ke {item['target']}"
    else:
        check = kind in ('card', 'gopay')
        number = 'nomor ' + item['pocket'] if 'pocket' in item else None
        account = find_pocket(number, None, difi, state, config)[0]
        learn = {number: 'sourceAccountId'} if number else {}
        if kind == 'gopay':
            type_, category, comment = INCOME, difi.categories[1, config['income_category']], 'Dari GoPay'
        else:
            type_ = EXPENSE
            comment = {'card': 'Kartu debit Jago', 'fee': f"Biaya saldo kurang, {item.get('merchant')}"}.get(kind) or item['merchant']
            category = None

    # Yang dibayar bulan ini tidak perlu diingatkan lagi, juga kalau transaksinya sudah dicatat sendiri
    bill = find_bill(difi.templates(), comment, amount, when.date()) if kind == 'payment' else None

    # Sudah dicatat sendiri oleh pengguna, atau sudah dicatat dari email yang sama tetapi berkas catatan hilang
    claimed = {record['id'] for record in state['records']} | set(state['claimed'])
    auto_tag = difi.tags.get(TAG_AUTO)
    for other in difi.between(when - timedelta(hours=3), when + timedelta(hours=3)):
        if other['sourceAmount'] != amount * 100 or other['id'] in claimed:
            continue
        # Hutang baru dan belanja yang dibayarin orang tidak lewat Jago, sedangkan bayar hutang dan uang pinjaman dicatat sebagai transfer
        source, target = other.get('sourceAccountId'), other.get('destinationAccountId')
        same = other['type'] == type_ and source not in difi.debts and target not in difi.debts
        paid_debt = type_ == EXPENSE and other['type'] == TRANSFER and source == account and target in difi.debts
        borrowed = type_ == INCOME and other['type'] == TRANSFER and target == account and source in difi.debts
        if not (same or paid_debt or borrowed):
            continue
        if auto_tag in (other.get('tagIds') or []) and other['time'] != int(when.timestamp()):
            continue
        if not dry:
            state['claimed'].append(other['id'])
            if bill:
                difi.set_bill_paid(bill)
        return f'{label} {comment} dilewati, sudah ada di DIFI'

    if type_ == EXPENSE:
        if kind == 'card':
            category = difi.categories.get((2, 'Lain-lain'))
        elif kind == 'fee':
            category = difi.categories.get((2, 'Lain-lain'))
        elif bill:
            category, comment = bill['categoryId'], bill['name']
        else:
            category, unsure = difi.expense_category(item['merchant'], amount)
            check = check or unsure
    category_name = next((name for (_, name), id in difi.categories.items() if id == category), '?')

    if not dry:
        created = difi.call('transactions/add.json', {
            'type': type_, 'categoryId': category, 'time': int(when.timestamp()), 'utcOffset': 420,
            'sourceAccountId': account, 'destinationAccountId': destination or '0',
            'sourceAmount': amount * 100, 'destinationAmount': amount * 100 if destination else 0,
            'hideAmount': False, 'tagIds': difi.tag_ids(check), 'pictureIds': [], 'comment': comment[:255]})
        for key, field in learn.items():
            state['learned'][key] = {'id': created['id'], 'time': int(when.timestamp()), 'field': field, 'account': account if field == 'sourceAccountId' else destination}
        if bill:
            difi.set_bill_paid(bill)
        state['records'].append({'id': created['id'], 'kind': kind, 'amount': amount, 'time': int(when.timestamp())})
    target = next((name for name, id in difi.accounts.items() if id == destination), None)
    return f"{label} {comment} -> {target or category_name}{' (perlu dicek)' if check else ''}"


def fetch(config, state):
    with open(os.path.join(FOLDER, 'gmail.key')) as file:
        password = file.read().strip()
    start = datetime.fromisoformat(config['start'])
    mailbox = imaplib.IMAP4_SSL('imap.gmail.com', 993, timeout=30)
    try:
        mailbox.login(config['mailbox'], password)
        mailbox.select('INBOX', readonly=True)
        since = max(start, datetime.now(WIB) - timedelta(days=30)) - timedelta(days=1)
        _, data = mailbox.uid('SEARCH', None, 'FROM', f'"{SENDER}"', 'SINCE', f"{since.day}-{list(MONTHS)[since.month - 1][:3]}-{since.year}")
        messages = []
        for uid in data[0].split():
            _, parts = mailbox.uid('FETCH', uid, '(BODY.PEEK[])')
            message = email.message_from_bytes(parts[0][1], policy=email.policy.default)
            key = str(message.get('Message-ID') or uid.decode())
            if key not in state['done'] and parsedate_to_datetime(str(message['Date'])) >= start:
                messages.append((parsedate_to_datetime(str(message['Date'])), key, message))
        return sorted(messages, key=lambda entry: entry[0])
    finally:
        try:
            mailbox.logout()
        except Exception:
            pass


# ---------------------------------------------------------------- tagihan rutin

def parse_bill(comment):
    """Sama dengan src/lib/bill.ts: jatuh tempo, tanggal aslinya, dan nama penerimanya. None kalau bukan tagihan."""
    due = payee = None
    for text in re.split(r'[;\r\n]+', comment or ''):
        m = re.fullmatch(r'jatuh-tempo\s*=\s*(\d{4})-(\d\d)-(\d\d)(?:\s+tgl\s+(\d{1,2}))?', text.strip(), re.I)
        try:
            if m and not due:
                due = date(int(m[1]), int(m[2]), int(m[3])), max(int(m[3]), min(31, int(m[4] or 0)))
        except ValueError:
            continue
        m = re.fullmatch(r'penerima\s*=\s*(.+)', text.strip(), re.I)
        payee = payee or (m and m[1].strip())
    return (*due, payee) if due else None


def next_bill(comment):
    due, day, _ = parse_bill(comment)
    year, month = divmod(due.year * 12 + due.month, 12)
    last = min(day, calendar.monthrange(year, month + 1)[1])
    mark = f'jatuh-tempo={year:04}-{month + 1:02}-{last:02}' + (f' tgl {day}' if last < day else '')
    return '; '.join(mark if text.lower().startswith('jatuh-tempo') else text for text in (item.strip() for item in re.split(r'[;\r\n]+', comment)) if text)


def find_bill(templates, merchant, amount, day):
    """Tagihan yang dibayar ke penerima ini. Kode unik QRIS membuat jumlahnya sedikit berbeda."""
    for template in templates:
        bill = parse_bill(template.get('comment'))
        price = template.get('sourceAmount', 0) // 100
        if bill and bill[2] and bill[2].lower() in merchant.lower() and template['type'] == EXPENSE and price <= amount <= price + 1000 and (bill[0] - day).days <= PAYMENT_DAYS:
            return template
    return None


# ---------------------------------------------------------------- pengingat


def unpaid_installments(comment, owed):
    """Sama dengan src/lib/installment.ts: yang sudah dibayar terlihat dari sisa hutangnya, mulai dari cicilan paling awal."""
    items = []
    for text in re.split(r'[;\r\n]+', comment):
        m = re.fullmatch(r'cicilan\s*=\s*(\d+|\d{1,3}(?:\.\d{3})+)\s*x\s*(\d{1,3})\s+mulai\s+(\d{4})-(\d\d)-(\d\d)', text.strip(), re.I)
        try:
            if m:
                date(int(m[3]), int(m[4]), int(m[5]))
        except ValueError:
            continue  # tanggal yang tidak ada juga diabaikan oleh DIFI
        for number in range(int(m[2]) if m else 0):
            year, month = divmod(int(m[3]) * 12 + int(m[4]) - 1 + number, 12)
            day = min(int(m[5]), calendar.monthrange(year, month + 1)[1])
            items.append((date(year, month + 1, day), _amount(m[1])))
    items.sort(key=lambda item: item[0])
    paid, unpaid = max(0, sum(amount for _, amount in items) - max(0, owed)), []
    for day, amount in items:
        settled = min(paid, amount)
        paid -= settled
        if amount > settled:
            unpaid.append((day, amount - settled))
    return unpaid


def reminders(accounts, today, templates=()):
    """Cicilan dan tagihan yang perlu diingatkan hari ini (3 hari sebelumnya, besok, hari ini, tiap 3 hari setelah lewat), dan dua yang berikutnya."""
    items = []
    for group in accounts:
        for account in group.get('subAccounts') or [group]:
            if group['category'] != DEBT_ACCOUNT or group.get('hidden') or account.get('hidden'):
                continue
            for day, amount in unpaid_installments(account.get('comment', ''), -int(account['balance']) // 100):
                items.append(((day - today).days, account['name'], amount, day))
    for template in templates:
        bill = None if template.get('hidden') else parse_bill(template.get('comment'))
        if bill:
            items.append(((bill[0] - today).days, template['name'], template.get('sourceAmount', 0) // 100, bill[0]))
    items.sort()
    due = [item for item in items if item[0] in (3, 1, 0) or item[0] < 0 and item[0] % 3 == 0]
    return due, [item for item in items if item[0] > 0 and item not in due][:2]


def remind(config, state, difi, now, send):
    """Paling banyak satu email sehari, setelah jam 7 pagi. Baru dianggap selesai kalau emailnya terkirim."""
    today = now.date().isoformat()
    if not config.get('remind_to') or now.hour < 7 or state.get('reminded') == today:
        return None
    due, upcoming = reminders(difi.call('accounts/list.json'), now.date(), difi.templates())
    if due:
        url = config.get('app_url') or ''
        url = f"{url.rstrip('/')}/mobile" if url.startswith('https://') else ''
        send(config, surat.subject(due), surat.plain(due, upcoming, url), surat.html(due, upcoming, url))
    state['reminded'] = today
    return f'Pengingat dikirim: {len(due)}' if due else None


def send_mail(config, subject, text, html):
    with open(os.path.join(FOLDER, 'gmail.key')) as file:
        password = file.read().strip()
    message = EmailMessage()
    message['Subject'], message['From'], message['To'] = subject, formataddr(('DIFI', config['mailbox'])), config['remind_to']
    message.set_content(text)
    message.add_alternative(html, subtype='html')
    with smtplib.SMTP_SSL('smtp.gmail.com', 465, timeout=30) as server:
        server.login(config['mailbox'], password)
        server.send_message(message)


def save(state):
    limit = datetime.now(WIB).timestamp() - 60 * 86400
    state['done'], state['claimed'] = state['done'][-3000:], state['claimed'][-3000:]
    state['records'] = [record for record in state['records'] if record['time'] > limit]
    path = os.path.join(FOLDER, 'state.json')
    with open(path + '.tmp', 'w') as file:
        json.dump(state, file)
    os.replace(path + '.tmp', path)


def log(text):
    line = f'{datetime.now(WIB):%Y-%m-%d %H:%M:%S} {text}'
    print(line)
    with open(os.path.join(FOLDER, 'catatan.txt'), 'a', encoding='utf8') as file:
        file.write(line + '\n')


def main():
    sys.stdout.reconfigure(encoding='utf8')
    dry = '--coba' in sys.argv
    with open(os.path.join(FOLDER, 'config.json'), encoding='utf8') as file:
        config = json.load(file)
    try:
        with open(os.path.join(FOLDER, 'state.json')) as file:
            state = json.load(file)
    except FileNotFoundError:
        state = {'done': [], 'claimed': [], 'records': []}

    with open(os.path.join(FOLDER, 'difi.key')) as file:
        difi = Difi(config['difi'], file.read().strip())

    if not dry:
        try:
            before = state.get('reminded')
            result = remind(config, state, difi, datetime.now(WIB), send_mail)
            if result:
                log(result)
            if state.get('reminded') != before:
                state.pop('remind_error', None)
                save(state)
        except Exception as error:
            # Pencatatan tetap jalan, pengingatnya dicoba lagi di putaran berikutnya
            if state.get('remind_error') != str(error):
                state['remind_error'] = str(error)
                save(state)
                log(f'GAGAL mengirim pengingat, dicoba lagi nanti: {type(error).__name__} {error}')

    messages = fetch(config, state)
    if not messages:
        return
    difi.load(config['default_account'])

    for _, key, message in messages:
        if not is_from_jago(message):
            result = f"DITOLAK: pengirim tidak terbukti dari Jago, \"{message.get('Subject')}\""
        else:
            item = parse(message)
            try:
                result = process(item, difi, state, config, dry) if item else None
            except Rejected as error:
                result = f"PERLU DICATAT SENDIRI: \"{message.get('Subject')}\" ditolak DIFI, {error}"
        if result:
            log(('[coba] ' if dry else '') + result)
        if not dry:
            # Disimpan setelah tiap email, supaya gangguan di tengah jalan tidak membuat catatan dobel
            state['done'].append(key)
            save(state)


def run_once(last_error=''):
    """Mengembalikan pesan galat. Galat yang sama tidak ditulis berulang-ulang."""
    try:
        main()
        return ''
    except Exception as error:
        text = f'GAGAL, dicoba lagi nanti: {type(error).__name__} {error}'
        if text != last_error:
            log(text)
        return text


if __name__ == '__main__':
    if '--terus' not in sys.argv:
        sys.exit(1 if run_once() else 0)

    lock = socket.socket()
    try:
        lock.bind(('127.0.0.1', 18077))  # mencegah dua pembaca berjalan bersamaan dan mencatat dobel
    except OSError:
        sys.exit('Pembaca email Jago sudah berjalan.')
    last = ''
    while True:
        last = run_once(last)
        time.sleep(300)
