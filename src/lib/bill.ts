import { addMonths, getDaysUntil, isValidDate } from './installment.ts';

// A payment long before the due date is not the payment of this bill
const PAYMENT_DAYS: number = 20;

/**
 * A bill which has to be paid every month is a template with a due date in its description, separated by semicolons:
 *   jatuh-tempo=2027-01-28           the next due date
 *   jatuh-tempo=2027-02-28 tgl 31    the next due date of a bill which is due on the 31st
 *   penerima=NAMA                    who receives the money, so tools/jago recognizes the payment
 *   tautan=https://contoh.id         where the bill is paid
 */
export interface Bill {
    readonly date: string;
    readonly day: number;
    readonly url: string;
}

const DUE_DATE_PATTERN: RegExp = /^jatuh-tempo\s*=\s*(\d{4}-\d{2}-\d{2})(?:\s+tgl\s+(\d{1,2}))?$/i;
const URL_PATTERN: RegExp = /^tautan\s*=\s*(https:\/\/[^\s;]+)$/i;
const BILL_ITEM_PATTERN: RegExp = /^(jatuh-tempo|penerima|tautan)\s*=/i;

function getItems(comment: string): string[] {
    return comment.split(/[;\r\n]+/).map(item => item.trim()).filter(item => !!item);
}

export function parseBill(comment: string): Bill | null {
    const items = getItems(comment);
    const match = items.map(item => DUE_DATE_PATTERN.exec(item)).find(item => !!item);
    const date = match?.[1];

    if (!date || !isValidDate(date)) {
        return null;
    }

    return {
        date: date,
        day: Math.max(+date.substring(8), Math.min(31, +(match[2] ?? 0))),
        url: items.map(item => URL_PATTERN.exec(item)?.[1]).find(url => !!url) ?? ''
    };
}

export function isPaymentOfBill(bill: Bill, today: string): boolean {
    return getDaysUntil(bill.date, today) <= PAYMENT_DAYS;
}

// What belongs to the bill is not a description of the payment
export function getCommentWithoutBill(comment: string): string {
    return getItems(comment).filter(item => !BILL_ITEM_PATTERN.test(item)).join('; ');
}

export function getCommentOfNextBill(comment: string): string {
    const bill = parseBill(comment);

    if (!bill) {
        return comment;
    }

    const lastDay = +addMonths(`${bill.date.substring(0, 8)}31`, 1).substring(8);
    const nextDay = Math.min(bill.day, lastDay);
    const nextDate = `${addMonths(`${bill.date.substring(0, 8)}01`, 1).substring(0, 8)}${nextDay.toString().padStart(2, '0')}`;

    return getItems(comment).map(item => DUE_DATE_PATTERN.test(item) ? `jatuh-tempo=${nextDate}${nextDay < bill.day ? ` tgl ${bill.day}` : ''}` : item).join('; ');
}
