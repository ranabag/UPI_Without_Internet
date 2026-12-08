'use strict';
const $ = id => document.getElementById(id);
const money = amount => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount);
const date = value => new Date(value).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
let accounts = [], history = [], recipient, pending, busy = false, phase = '', version = 0;
const current = () => accounts.find(a => a.vpa === $('sender').value);
const nameOf = vpa => accounts.find(a => a.vpa === vpa)?.holderName || vpa;

function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
}
function recall(key) {
    try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}
function remember(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Session storage can be unavailable. */ }
}
async function api(url, options) {
    const response = await fetch(url, {cache:'no-store', ...options});
    if (!response.ok) throw new Error('Request failed');
    return response.json();
}
function showWallet() {
    const sender = current();
    if (!sender) return;
    $('greet').textContent = 'Hello, ' + sender.holderName;
    $('balance').textContent = money(sender.balance);
    $('vpa').textContent = sender.vpa;
    $('contacts').replaceChildren();
    accounts.forEach((person,index) => {
        if (person.vpa === sender.vpa) return;
        const button = element('button','contact','');
        button.setAttribute('aria-label','Pay ' + person.holderName);
        const icon = element('span','avatar tone' + index % 4, person.holderName.slice(0,1));
        icon.setAttribute('aria-hidden','true');
        button.append(icon,element('span','',person.holderName));
        button.onclick = () => openPayment(person);
        $('contacts').append(button);
    });
    const list = $('history');
    list.replaceChildren();
    const recent = history.filter(t => t.senderVpa === sender.vpa || t.receiverVpa === sender.vpa);
    if (!recent.length) {
        const empty = element('div','empty','');
        const symbol = element('i','','↔');
        symbol.setAttribute('aria-hidden','true');
        empty.append(symbol,element('b','','No recent payments'),element('p','','Your demo payments will appear here.'));
        list.append(empty);
    }
    recent.forEach(t => {
        const sent = t.senderVpa === sender.vpa, settled = t.status === 'SETTLED';
        const person = nameOf(sent ? t.receiverVpa : t.senderVpa);
        const row = element('div','tx',''), detail = element('div','','');
        const title = settled ? (sent ? 'Paid ' : 'From ') + person : 'Declined · ' + person;
        detail.append(element('b','',title),element('small','',date(t.settledAt)));
        row.append(element('span','avatar ' + (sent ? 'tone0' : 'tone2'),sent ? '↗' : '↙'),detail,
            element('strong',!sent && settled ? 'plus' : '',(settled ? (sent ? '−' : '+') : '') + money(t.amount)));
        list.append(row);
    });
}
async function refresh() {
    const request = ++version;
    try {
        const [people, tx] = await Promise.all([api('/api/accounts'),api('/api/transactions')]);
        if (request !== version) return;
        const selected = $('sender').value || recall('wallet-account') || 'alice@demo';
        accounts = people.sort((a,b) => a.holderName.localeCompare(b.holderName));
        history = tx;
        $('sender').replaceChildren(...accounts.map(a => new Option(a.holderName,a.vpa)));
        if (accounts.some(a => a.vpa === selected)) $('sender').value = selected;
        $('sender').disabled = !accounts.length;
        $('notice').textContent = '';
        showWallet();
    } catch {
        if (request === version) $('notice').textContent = 'Couldn’t refresh the wallet. Check your connection and tap Refresh.';
    }
}
function openPayment(person) {
    recipient = person;
    pending = null;
    phase = 'entry';
    $('form').hidden = false;
    $('confirmation').hidden = true;
    $('error').textContent = '';
    $('amount').value = '';
    $('person').textContent = person.holderName + ' · ' + person.vpa;
    $('title').textContent = 'Pay ' + person.holderName;
    $('funds').textContent = 'Available · ' + money(current().balance);
    $('sheet').showModal();
    $('amount').focus();
}
function review() {
    phase = 'review';
    $('title').textContent = 'Review payment';
    $('person').textContent = 'From ' + nameOf(pending.sender) + ' to ' + nameOf(pending.receiver);
    $('form').hidden = true;
    $('confirmation').hidden = false;
    $('total').textContent = money(pending.amount);
    $('message').textContent = 'This payment uses shared demo funds.';
    $('confirm').textContent = 'Pay ' + money(pending.amount);
    $('edit').hidden = false;
    $('confirm').focus();
}
$('form').onsubmit = e => {
    e.preventDefault();
    const value = $('amount').value.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
        $('error').textContent = 'Enter an amount above ₹0 with up to two decimal places.';return;
    }
    if (Number(value) > Number(current().balance)) {
        $('error').textContent = 'This amount exceeds your demo balance.';return;
    }
    pending = {id:crypto.randomUUID(),sender:current().vpa,receiver:recipient.vpa,amount:value};
    review();
};
async function pay() {
    if (busy) return;
    if (phase === 'done') { $('sheet').close(); return; }
    busy = true;
    remember('wallet-pending',pending);
    $('confirm').disabled = true;
    $('close').disabled = true;
    $('edit').hidden = true;
    $('title').textContent = 'Payment pending';
    $('message').textContent = 'Relaying your demo payment and checking the result…';
    $('confirm').textContent = 'Processing…';
    try {
        const receipt = await api('/api/demo/payments/'+pending.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending)});
        const paid = receipt.status === 'SETTLED';
        phase = 'done';
        remember('wallet-pending',null);
        $('title').textContent = paid ? 'Payment successful' : 'Payment declined';
        $('person').textContent = 'To ' + nameOf(receipt.receiverVpa) + ' · ' + receipt.receiverVpa;
        $('message').textContent = paid ? 'Demo payment received · Ref ' + receipt.id + ' · ' + date(receipt.settledAt)
            : 'The sender had insufficient funds at settlement. No demo funds moved.';
        $('confirm').textContent = 'Done';
        await refresh();
    } catch {
        phase = 'retry';
        $('title').textContent = 'Awaiting confirmation';
        $('message').textContent = 'Check again using the same payment reference.';
        $('confirm').textContent = 'Check payment';
    } finally {
        busy = false;
        $('close').disabled = false;
        $('confirm').disabled = false;
        $('confirm').focus();
    }
}
function restorePending() {
    const saved = recall('wallet-pending');
    if (!saved?.id || !accounts.some(a=>a.vpa===saved.receiver)) return false;
    pending = saved;
    review();
    phase = 'retry';
    $('edit').hidden = true;
    $('title').textContent = 'Awaiting confirmation';
    $('message').textContent = 'Check the result of your last demo payment.';
    $('confirm').textContent = 'Check payment';
    if (!$('sheet').open) $('sheet').showModal();
    return true;
}
$('contacts').addEventListener('click',e => {
    if (recall('wallet-pending') && e.target.closest('button')) {
        e.stopImmediatePropagation();restorePending();
    }
},true);
$('sender').onchange = () => {remember('wallet-account',$('sender').value);showWallet();};
$('refresh').onclick = refresh;
$('confirm').onclick = pay;
$('close').onclick = () => $('sheet').close();
$('sheet').addEventListener('cancel',e => {if (busy) e.preventDefault();});
$('edit').onclick = () => {
    const amount = pending.amount;
    $('sheet').close();openPayment(recipient);$('amount').value = amount;
};
document.querySelectorAll('[data-value]').forEach(btn => btn.onclick = () => {
    $('amount').value = btn.dataset.value;$('error').textContent = '';$('amount').focus();
});
refresh().then(restorePending);
document.addEventListener('visibilitychange',() => {if (!document.hidden && !busy) refresh();});
