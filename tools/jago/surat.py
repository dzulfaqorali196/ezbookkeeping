"""Isi email pengingat cicilan. Semua gaya ditulis langsung di elemennya, karena aplikasi email sering membuang <style>."""
from html import escape

MONTHS = 'Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember'.split()
FONT = "font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif"
BRAND, RED, ORANGE, INK, MUTED, LINE = '#b8693a', '#c62828', '#b85c00', '#1f1a17', '#6f6660', '#ece5df'


def rupiah(amount):
    return f'Rp{amount:,}'.replace(',', '.')


def long_date(day):
    return f'{day.day} {MONTHS[day.month - 1]} {day.year}'


def when(left):
    return {1: 'besok', 0: 'hari ini'}.get(left, f'{left} hari lagi' if left > 0 else f'telat {-left} hari')


def subject(due):
    if len(due) == 1:
        left, name, amount, _ = due[0]
        return f'{name} {rupiah(amount)} ' + (f'sudah {when(left)}' if left < 0 else f'jatuh tempo {when(left)}')
    late = sum(left < 0 for left, *_ in due)
    return f'{len(due)} cicilan perlu dibayar, total {rupiah(sum(item[2] for item in due))}' + (f' ({late} sudah telat)' if late else '')


def plain(due, upcoming, url):
    rows = lambda items: '\n'.join(f'- {name} {rupiah(amount)}, {when(left)} ({long_date(day)})' for left, name, amount, day in items)
    return ('Cicilan yang perlu dibayar:\n\n' + rows(due) + ('\n\nBerikutnya:\n' + rows(upcoming) if upcoming else '')
            + '\n\nSetelah membayar, catat di DIFI lewat Hutang > Bayar supaya pengingatnya berhenti.\n' + (f'\nBuka DIFI: {url}\n' if url else ''))


def _due_row(item, first):
    left, name, amount, day = item
    color, background = (RED, '#fdecea') if left < 0 else (ORANGE, '#fff2e2') if left <= 1 else (BRAND, '#f8eee7')
    border = '' if first else f'border-top:1px solid {LINE};'
    return f'''<tr><td style="{border}padding:18px 24px;{FONT}">
<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:{background};color:{color};font-size:13px;font-weight:600">{when(left).capitalize()}</span>
<div style="margin-top:10px;color:{INK};font-size:17px;line-height:1.35">{escape(name)}</div>
<div style="color:{INK};font-size:30px;line-height:1.25;font-weight:700">{rupiah(amount)}</div>
<div style="margin-top:2px;color:{MUTED};font-size:14px">Jatuh tempo {long_date(day)}</div>
</td></tr>'''


def _upcoming_row(item):
    left, name, amount, day = item
    return f'''<tr><td style="padding:5px 0;{FONT};font-size:14px;line-height:1.4;color:{INK}">{escape(name)}<br><span style="color:{MUTED};font-size:13px">{long_date(day)}</span></td>
<td align="right" valign="top" style="padding:5px 0 5px 12px;{FONT};font-size:14px;color:{INK};white-space:nowrap">{rupiah(amount)}</td></tr>'''


def html(due, upcoming, url):
    total = sum(item[2] for item in due)
    button = f'''<tr><td style="padding:4px 24px 8px"><a href="{escape(url, quote=True)}" style="display:block;padding:14px 20px;border-radius:999px;background:{BRAND};color:#ffffff;{FONT};font-size:16px;font-weight:600;text-align:center;text-decoration:none">Buka DIFI</a></td></tr>''' if url else ''
    total_row = f'''<tr><td style="border-top:1px solid {LINE};padding:14px 24px;{FONT};font-size:15px;color:{INK}">Total <b style="float:right">{rupiah(total)}</b></td></tr>''' if len(due) > 1 else ''
    upcoming_rows = f'''<tr><td style="border-top:1px solid {LINE};padding:16px 24px 18px">
<div style="{FONT};font-size:13px;font-weight:600;color:{MUTED};padding-bottom:4px">Berikutnya</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">{''.join(map(_upcoming_row, upcoming))}</table></td></tr>''' if upcoming else ''
    return f'''<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Pengingat cicilan</title></head>
<body style="margin:0;padding:0;background:#f4efeb">
<div style="display:none;max-height:0;overflow:hidden">{escape(', '.join(f'{name} {when(left)}' for left, name, *_ in due))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4efeb"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:460px">
<tr><td style="padding:4px 12px 14px;{FONT};font-size:18px;font-weight:700;letter-spacing:.5px;color:{BRAND}">DIFI <span style="font-weight:400;letter-spacing:0;color:{MUTED};font-size:14px">&nbsp;Pengingat cicilan</span></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:20px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
{''.join(_due_row(item, not index) for index, item in enumerate(due))}
{total_row}{button}
<tr><td style="padding:8px 24px 18px;{FONT};font-size:13px;line-height:1.5;color:{MUTED}">Sudah bayar? Catat di <b>Hutang &rsaquo; Bayar</b> supaya pengingatnya berhenti.{' Nyalakan Tailscale dulu sebelum membuka DIFI.' if url else ''}</td></tr>
{upcoming_rows}
</table></td></tr>
<tr><td style="padding:14px 12px;{FONT};font-size:12px;line-height:1.5;color:{MUTED};text-align:center">Dikirim otomatis dari laptopmu.</td></tr>
</table></td></tr></table></body></html>'''
