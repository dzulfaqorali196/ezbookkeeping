import email
import email.policy
import unittest
from datetime import date, datetime

import jago
import surat

AUTH = 'mx.google.com; dkim=pass header.i=@jago.com header.s=mail; spf=pass smtp.mailfrom=bounce@mail04.jago.com'


def make(subject, body, sender='Jago <noreply@jago.com>', auth=AUTH, extra=''):
    raw = f'{extra}Authentication-Results: {auth}\r\nFrom: {sender}\r\nSubject: {subject}\r\nDate: Sat, 26 Dec 2026 09:42:55 +0000\r\nMessage-ID: <{abs(hash(subject + body))}@x>\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<html><head><style>p {{ color: red }}</style></head><body><p>Hello Budi,</p>{body}<p>Enjoy managing your money</p></body></html>'
    return email.message_from_bytes(raw.encode(), policy=email.policy.default)


def payment(merchant='TOKO CONTOH JAKARTA', amount='21.000', pocket='111122223333', status='Successful', number=' 9360091433466000000', at='26 December 2026, 16:42'):
    rows = (('From', pocket), ('To', f'{merchant}<br>{number}'), ('Amount', f'Rp {amount}'), ('Transaction Date', f'{at} WIB'), ('Transaction Status', status), ('Tip Amount', 'Rp 0'))
    return make(f'You have made a payment to {merchant}', '<table>' + ''.join(f'<tr><td>{a}</td>\r\n<td>{b}</td></tr>' for a, b in rows) + '</table>')


def card(amount):
    return make('You have made a transaction using your debit card', f'<p>You have recently made a transaction of Rp{amount} using your Jago debit card.</p>')


def reversal(amount):
    return make('Money has been reversed', f'<p>Your outgoing transfer of Rp{amount} to CONTOH SG has been reversed.</p>')


class FakeDifi(jago.Difi):
    retry_wait = 0

    def __init__(self):
        self.pockets = {'Main Pocket': 'a1', 'Tabungan': 'a2', 'Pocket lain': 'a3'}
        self.accounts = {**self.pockets, 'Bank Contoh': 'b1'}
        self.debts = {'d1'}
        self.pocket_guess = 'a2'
        self.categories = {(2, 'Makan'): 'c1', (2, 'Lain-lain'): 'c2', (3, 'Pindah antar rekening'): 'c3', (1, 'Refund dan lainnya'): 'c4'}
        self.tags, self.items, self.ai, self.next, self.bills = {}, [], 'c1', 0, []

    def call(self, path, body=None, timeout=60):
        if path == 'transactions/add.json':
            self.next += 1
            self.items.append({**body, 'id': f't{self.next}'})
            return self.items[-1]
        if path == 'transactions/delete.json':
            self.items = [item for item in self.items if item['id'] != body['id']]
            return True
        if path.startswith('transaction/templates/list.json'):
            return self.bills
        if path == 'transaction/templates/modify.json':
            self.bills = [{**item, **body} if item['id'] == body['id'] else item for item in self.bills]
            return body
        if path == 'transaction/tags/add.json':
            return {'id': 'tag-' + body['name']}
        if path.startswith('transactions/list.json'):
            return {'items': [item for item in reversed(self.items) if item['type'] == 3]}
        if path.startswith('llm/') and body['text'].startswith('transfer'):
            if self.ai is None:
                raise RuntimeError('mati')
            return {'type': 4, 'destinationAccountId': self.pocket_guess}
        if path.startswith('llm/'):
            if self.ai is None:
                raise RuntimeError('mati')
            return {'type': 3, 'categoryId': self.ai}
        raise AssertionError(path)

    def between(self, start, end):
        return [item for item in self.items if start.timestamp() <= item['time'] <= end.timestamp()]


CONFIG = {'other_pocket': 'Pocket lain', 'default_account': 'Main Pocket', 'move_category': 'Pindah antar rekening', 'income_category': 'Refund dan lainnya'}


class ParseTest(unittest.TestCase):
    def test_payment(self):
        item = jago.parse(payment())
        self.assertEqual(item, {'kind': 'payment', 'pocket': '111122223333', 'merchant': 'TOKO CONTOH JAKARTA', 'amount': 21000, 'time': datetime(2026, 12, 26, 16, 42, tzinfo=jago.WIB)})
        self.assertEqual(jago.parse(payment(merchant='Toko 88 Jaya', number=''))['merchant'], 'Toko 88 Jaya')
        self.assertEqual(jago.parse(payment(amount='1.250.500'))['amount'], 1250500)

    def test_other_kinds(self):
        self.assertEqual((jago.parse(card('20.388'))['kind'], jago.parse(card('20.388'))['amount']), ('card', 20388))
        self.assertEqual(jago.parse(reversal('20.388'))['merchant'], 'CONTOH SG')
        move = jago.parse(make('Money moved between your Pockets', '<p>Rp50.000 has been moved from your Main Pocket Pocket to your Tabungan Pocket.</p>'))
        self.assertEqual((move['source'], move['target'], move['amount']), ('Main Pocket', 'Tabungan', 50000))
        fee = jago.parse(make("You've been charged an insufficient funds fee.", '<p>You have been charged a fee of Rp Rp5.000 because the balance in the linked pocket is insufficient for Visa transactions at CONTOH.IO &#43;1917 NY . You can use the Auto-Budgeting feature</p>'))
        self.assertEqual((fee['kind'], fee['amount'], fee['merchant']), ('fee', 5000, 'CONTOH.IO +1917 NY'))
        self.assertEqual(jago.parse(make('Your Jago Pocket has received some money from GoPay', '<p>Your Jago Pocket has received Rp60.000 from a GoPay account.</p>'))['kind'], 'gopay')
        self.assertEqual(jago.parse(make("You've received some money", '<p>From: 1 To: 2</p>'))['kind'], 'incoming')

    def test_ignored_and_changed_formats(self):
        for subject in ('Your debit card has been activated', "You've updated the details for one of your debit cards", 'You have changed your Jago account information'):
            self.assertIsNone(jago.parse(make(subject, '<p>Rp1.000</p>')))
        self.assertEqual(jago.parse(payment(status='Failed'))['kind'], 'unknown')
        self.assertEqual(jago.parse(make('Money has been reversed', '<p>format baru</p>'))['kind'], 'unknown')

    def test_sender_must_be_proven(self):
        self.assertTrue(jago.is_from_jago(payment()))
        self.assertFalse(jago.is_from_jago(make('x', '', sender='Jago <noreply@jago.com.contoh.id>')))
        self.assertFalse(jago.is_from_jago(make('x', '', sender='"noreply@jago.com" <a@b.com>')))
        self.assertFalse(jago.is_from_jago(make('x', '', auth='mx.google.com; dkim=fail header.i=@jago.com')))
        self.assertFalse(jago.is_from_jago(make('x', '', auth='mx.google.com; dkim=pass header.i=@notjago.com')))
        self.assertFalse(jago.is_from_jago(make('x', '', auth='palsu.com; dkim=pass header.i=@jago.com')))
        self.assertFalse(jago.is_from_jago(make('x', '', extra='Authentication-Results: mx.google.com; dkim=pass header.i=@penipu.com\r\n')))


class ProcessTest(unittest.TestCase):
    def setUp(self):
        self.difi, self.state = FakeDifi(), {'done': [], 'claimed': [], 'records': []}

    def run_mail(self, message, dry=False):
        return jago.process(jago.parse(message), self.difi, self.state, CONFIG, dry)

    def test_payment_is_recorded_with_tag(self):
        self.run_mail(payment())
        item = self.difi.items[0]
        self.assertEqual((item['type'], item['categoryId'], item['sourceAmount'], item['sourceAccountId'], item['comment'], item['tagIds']), (3, 'c1', 2100000, 'a1', 'TOKO CONTOH JAKARTA', ['tag-Otomatis']))

    def test_corrected_category_is_remembered(self):
        self.run_mail(payment())
        self.difi.items[0]['categoryId'], self.difi.ai = 'c2', 'c1'
        self.run_mail(payment(amount='5.000'))
        self.assertEqual(self.difi.items[1]['categoryId'], 'c2')

    def test_works_without_ai_but_asks_for_a_check(self):
        self.difi.ai = None
        self.run_mail(payment())
        self.assertEqual((self.difi.items[0]['categoryId'], self.difi.items[0]['tagIds']), ('c2', ['tag-Otomatis', 'tag-Perlu dicek']))

    def test_ai_cannot_choose_other_kinds_of_categories(self):
        self.difi.ai = 'c4'
        self.run_mail(payment())
        self.assertEqual(self.difi.items[0]['categoryId'], 'c2')

    def test_pocket_number_follows_the_correction_of_the_user(self):
        self.run_mail(payment(pocket='999'))
        self.assertEqual(self.difi.items[0]['sourceAccountId'], 'a1')
        self.difi.items[0]['sourceAccountId'] = 'a2'
        self.run_mail(payment(pocket='999', amount='5.000'))
        self.run_mail(payment(pocket='888', amount='6.000'))
        self.assertEqual([item['sourceAccountId'] for item in self.difi.items], ['a2', 'a2', 'a1'])

    def test_debts_are_not_mistaken_for_payments(self):
        when = int(datetime(2026, 12, 26, 16, 0, tzinfo=jago.WIB).timestamp())
        manual = {'sourceAmount': 2100000, 'time': when, 'categoryId': 'c1', 'comment': 'x'}
        self.difi.items.append({**manual, 'id': 'dibayarin', 'type': 3, 'sourceAccountId': 'd1'})
        self.difi.items.append({**manual, 'id': 'pinjam', 'type': 4, 'sourceAccountId': 'd1', 'destinationAccountId': 'a1'})
        self.assertNotIn('sudah ada', self.run_mail(payment()))
        self.assertEqual(len(self.difi.items), 3)

    def test_paid_debt_is_not_recorded_again(self):
        when = int(datetime(2026, 12, 26, 16, 0, tzinfo=jago.WIB).timestamp())
        self.difi.items.append({'id': 'bayar', 'type': 4, 'sourceAmount': 2100000, 'time': when, 'categoryId': 'c3', 'comment': 'x', 'sourceAccountId': 'a1', 'destinationAccountId': 'd1'})
        self.assertIn('sudah ada', self.run_mail(payment()))

    def test_pocket_move_is_not_mistaken_for_a_paid_debt(self):
        when = int(datetime(2026, 12, 26, 16, 42, tzinfo=jago.WIB).timestamp())
        self.difi.items.append({'id': 'bayar', 'type': 4, 'sourceAmount': 2100000, 'time': when, 'categoryId': 'c3', 'comment': 'x', 'sourceAccountId': 'a1', 'destinationAccountId': 'd1'})
        self.assertNotIn('sudah ada', self.run_mail(make('Money moved between your Pockets', '<p>Rp21.000 has been moved from your Tabungan Pocket to your Main Pocket Pocket.</p>')))
        self.assertIn('sudah ada', self.run_mail(payment()))

    def test_category_of_new_debts_is_never_used(self):
        difi = jago.Difi('http://x', 't')
        accounts = [{'name': 'Hutang', 'category': 5, 'id': 'g', 'subAccounts': [{'name': 'A', 'id': 'd1'}]}, {'name': 'Main Pocket', 'category': 8, 'id': 'a1'}]
        categories = {'2': [{'subCategories': [{'name': 'Hutang baru', 'type': 2, 'id': 'h', 'comment': 'Tipe = hutang'}, {'name': 'Makan', 'type': 2, 'id': 'm', 'comment': ''}]}]}
        difi.call = lambda path, body=None: accounts if path.startswith('accounts') else categories if 'categories' in path else []
        difi.load('Main Pocket')
        self.assertEqual((difi.debts, difi.categories), ({'d1'}, {(2, 'Makan'): 'm'}))

    def test_manual_entry_is_not_duplicated(self):
        when = int(datetime(2026, 12, 26, 17, 30, tzinfo=jago.WIB).timestamp())
        self.difi.items.append({'id': 'manual', 'type': 3, 'sourceAmount': 2100000, 'time': when, 'categoryId': 'c1', 'comment': 'wafel'})
        self.assertIn('sudah ada', self.run_mail(payment()))
        # Pembelian kedua dengan jumlah yang sama tetap dicatat
        self.run_mail(payment(at='26 December 2026, 17:00'))
        self.assertEqual(len(self.difi.items), 2)

    def test_two_purchases_with_the_same_amount(self):
        self.run_mail(payment())
        self.run_mail(payment(at='26 December 2026, 16:50'))
        self.assertEqual(len(self.difi.items), 2)

    def test_same_mail_is_not_duplicated_when_the_state_is_lost(self):
        self.run_mail(payment())
        self.state = {'done': [], 'claimed': [], 'records': []}
        self.difi.tags = {'Otomatis': 'tag-Otomatis'}
        self.run_mail(payment())
        self.assertEqual(len(self.difi.items), 1)

    def test_reversal_only_deletes_the_automatic_entry(self):
        self.difi.items.append({'id': 'manual', 'type': 3, 'sourceAmount': 2038800, 'time': 1, 'categoryId': 'c1', 'comment': ''})
        self.run_mail(card('20.388'))
        self.assertEqual(len(self.difi.items), 2)
        self.run_mail(reversal('20.388'))
        self.assertEqual([item['id'] for item in self.difi.items], ['manual'])
        self.assertIn('tidak ada catatan', self.run_mail(reversal('20.388')))
        self.assertEqual(len(self.difi.items), 1)

    def test_changed_entry_is_not_deleted(self):
        self.run_mail(card('20.388'))
        self.difi.items[0]['sourceAmount'] = 100
        self.run_mail(reversal('20.388'))
        self.assertEqual(len(self.difi.items), 1)

    def move(self, target, amount='50.000'):
        return self.run_mail(make('Money moved between your Pockets', f'<p>Rp{amount} has been moved from your Main Pocket Pocket to your {target} Pocket.</p>'))

    def test_move_between_known_pockets(self):
        self.assertNotIn('perlu dicek', self.move('Tabungan'))
        item = self.difi.items[0]
        self.assertEqual((item['type'], item['sourceAccountId'], item['destinationAccountId'], item['destinationAmount']), (4, 'a1', 'a2', 5000000))

    def test_pocket_with_another_name_is_guessed_once_and_remembered(self):
        self.assertIn('Tabungan (perlu dicek)', self.move('My Savings'))
        self.difi.pocket_guess = 'a3'
        self.assertNotIn('perlu dicek', self.move('My Savings', '10.000'))
        self.assertEqual([item['destinationAccountId'] for item in self.difi.items], ['a2', 'a2'])

    def test_pocket_name_follows_the_correction_of_the_user(self):
        self.move('My Savings')
        self.difi.items[0]['destinationAccountId'] = 'a3'
        self.move('My Savings', '10.000')
        self.assertEqual(self.difi.items[1]['destinationAccountId'], 'a3')

    def test_guess_is_not_remembered_when_ai_is_down(self):
        self.difi.ai = None
        self.assertIn('Pocket lain (perlu dicek)', self.move('My Savings'))
        self.difi.ai = 'c1'
        self.assertIn('Tabungan (perlu dicek)', self.move('My Savings', '10.000'))

    def test_unrecognized_pocket_uses_the_other_pocket(self):
        for guess in (None, '0', 'b1'):
            self.difi.pocket_guess = guess
            self.assertIn('Pocket lain (perlu dicek)', self.move(f'Asing {guess}'))

    def test_move_inside_one_account_is_reported(self):
        self.difi.pocket_guess = 'a1'
        self.assertIn('PERLU DICATAT SENDIRI', self.move('Utama Saya'))
        self.assertEqual(self.difi.items, [])

    def test_dry_run_changes_nothing(self):
        self.run_mail(payment(), dry=True)
        self.assertEqual((self.difi.items, self.state['records'], self.state['claimed']), ([], [], []))


class BillTest(unittest.TestCase):
    def setUp(self):
        self.difi, self.state = FakeDifi(), {'done': [], 'claimed': [], 'records': []}
        self.difi.bills = [{'id': 'b', 'name': 'Server', 'type': 3, 'categoryId': 'c2', 'sourceAccountId': 'a1', 'sourceAmount': 2000000, 'comment': 'jatuh-tempo=2027-01-10; penerima=toko contoh; tautan=https://contoh.id'}]

    def pay(self, **mail):
        return jago.process(jago.parse(payment(**mail)), self.difi, self.state, CONFIG, False)

    def test_payment_of_a_bill_is_named_and_moves_the_due_date(self):
        self.assertIn('Server -> Lain-lain', self.pay(amount='20.179'))
        self.assertEqual((self.difi.items[0]['categoryId'], self.difi.items[0]['comment']), ('c2', 'Server'))
        self.assertEqual(self.difi.bills[0]['comment'], 'jatuh-tempo=2027-02-10; penerima=toko contoh; tautan=https://contoh.id')
        self.pay(amount='20.555', at='26 December 2026, 18:42')
        self.assertIn('2027-02-10', self.difi.bills[0]['comment'])
        self.assertEqual(self.difi.items[1]['comment'], 'TOKO CONTOH JAKARTA')

    def test_other_payments_are_not_bills(self):
        for mail in ({'amount': '19.000'}, {'amount': '21.500'}, {'amount': '20.100', 'merchant': 'WARUNG LAIN'}):
            self.pay(**mail)
        self.assertIn('2027-01-10', self.difi.bills[0]['comment'])

    def test_bill_which_was_recorded_by_the_user(self):
        self.difi.items.append({'id': 'x', 'type': 3, 'sourceAmount': 2017900, 'time': int(datetime(2026, 12, 26, 16, 40, tzinfo=jago.WIB).timestamp()), 'comment': 'server'})
        self.assertIn('dilewati', self.pay(amount='20.179'))
        self.assertIn('2027-02-10', self.difi.bills[0]['comment'])

    def test_day_is_kept_after_a_shorter_month(self):
        february = jago.next_bill('a; jatuh-tempo=2027-01-31')
        self.assertEqual((february, jago.next_bill(february)), ('a; jatuh-tempo=2027-02-28 tgl 31', 'a; jatuh-tempo=2027-03-31'))
        self.assertEqual(jago.next_bill('jatuh-tempo=2027-12-05'), 'jatuh-tempo=2028-01-05')
        self.assertEqual((jago.parse_bill('jatuh-tempo=2027-02-30'), jago.parse_bill(''), jago.parse_bill(None)), (None, None, None))

    def test_reminder(self):
        due, _ = jago.reminders([], date(2027, 1, 7), self.difi.bills)
        self.assertEqual(due, [(3, 'Server', 20000, date(2027, 1, 10))])
        self.assertEqual(jago.reminders([], date(2027, 1, 7), [{**self.difi.bills[0], 'hidden': True}]), ([], []))


class ReminderTest(unittest.TestCase):
    PLAN = 'catatan; cicilan=1.000 x3 mulai 2027-01-31; cicilan=5000 x1 mulai 2027-02-01'

    def accounts(self, owed=8000, **others):
        debt = {'name': 'Aplikasi', 'comment': self.PLAN, 'balance': str(-owed * 100), **others}
        return [{'category': 5, 'name': 'Hutang', 'subAccounts': [debt]}, {'category': 1, 'name': 'Dompet', 'balance': '-800000', 'comment': self.PLAN}]

    def test_payments_settle_the_earliest_installments(self):
        show = lambda owed: [(f'{day:%m-%d}', amount) for day, amount in jago.unpaid_installments(self.PLAN, owed)]
        self.assertEqual(show(8000), [('01-31', 1000), ('02-01', 5000), ('02-28', 1000), ('03-31', 1000)])
        self.assertEqual(show(6500), [('02-01', 4500), ('02-28', 1000), ('03-31', 1000)])
        self.assertEqual((show(0), len(show(99999)), jago.unpaid_installments('', 500)), ([], 4, []))
        self.assertEqual(jago.unpaid_installments('cicilan=5 x2 mulai 2027-01-00; cicilan=5 x2 mulai 2027-02-31; cicilan=5 x2 mulai 2027-13-01', 500), [])

    def test_days_of_reminders(self):
        days = [day for day in range(1, 32) if jago.reminders(self.accounts(1000), date(2027, 3, day))[0]]
        self.assertEqual(days, [28, 30, 31])
        self.assertEqual([day for day in range(1, 13) if jago.reminders(self.accounts(1000), date(2027, 4, day))[0]], [3, 6, 9, 12])
        self.assertEqual(jago.reminders(self.accounts(), date(2027, 1, 31)), (
            [(0, 'Aplikasi', 1000, date(2027, 1, 31)), (1, 'Aplikasi', 5000, date(2027, 2, 1))], [(28, 'Aplikasi', 1000, date(2027, 2, 28)), (59, 'Aplikasi', 1000, date(2027, 3, 31))]))
        self.assertEqual(jago.reminders(self.accounts(hidden=True), date(2027, 1, 31)), ([], []))

    def test_content_of_the_email(self):
        due, later = [(-6, '<b>Budi</b> & co', 1250000, date(2027, 1, 9))], [(18, 'Lain', 5000, date(2027, 2, 2))]
        self.assertEqual(surat.subject(due), '<b>Budi</b> & co Rp1.250.000 sudah telat 6 hari')
        self.assertEqual(surat.subject([(1, 'A', 1000, date(2027, 1, 9))]), 'A Rp1.000 jatuh tempo besok')
        self.assertEqual(surat.subject(due + later), '2 tagihan perlu dibayar, total Rp1.255.000 (1 sudah telat)')
        page = surat.html(due, later, 'https://contoh.id/mobile#!/debt')
        for text in ('&lt;b&gt;Budi&lt;/b&gt; &amp; co', 'Rp1.250.000', 'Telat 6 hari', '9 Januari 2027', '2 Februari 2027', 'href="https://contoh.id/mobile#!/debt"'):
            self.assertIn(text, page)
        self.assertNotIn('<b>Budi', page)
        self.assertNotIn('Total', page)
        self.assertNotIn('href', surat.html(due, [], ''))
        self.assertIn('Total', surat.html(due + later, [], ''))
        self.assertIn('- <b>Budi</b> & co Rp1.250.000, telat 6 hari (9 Januari 2027)', surat.plain(due, later, ''))

    def test_one_email_each_day_and_again_after_a_failure(self):
        difi, sent, state = FakeDifi(), [], {}
        difi.call = lambda path, body=None: [] if 'templates' in path else self.accounts()
        run = lambda hour, send, **config: jago.remind({'remind_to': 'a@contoh.id', **config}, state, difi, datetime(2027, 1, 31, hour, tzinfo=jago.WIB), send)
        self.assertIsNone(run(6, None))
        self.assertIsNone(run(9, None, remind_to=''))

        def broken(*_):
            raise OSError('putus')
        self.assertRaises(OSError, run, 8, broken)
        self.assertIn('2', run(8, lambda config, *content: sent.append(content), app_url='https://contoh.id/'))
        self.assertIsNone(run(9, None))
        self.assertEqual(sent[0][0], '2 tagihan perlu dibayar, total Rp6.000')
        self.assertIn('- Aplikasi Rp5.000, besok', sent[0][1])
        self.assertIn('https://contoh.id/mobile', sent[0][2])


if __name__ == '__main__':
    unittest.main()
