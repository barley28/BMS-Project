/* ==========================================================================
   STATE & CONSTANTS
   ========================================================================== */

let activeType = 'official-receipt';
let zoomScale = 1.0;
const historyKey = 'receipt_gen_drafts';

// Initial state for dynamic line items
const itemTemplates = {
  'official-receipt': () => createItemRowOfficial('', 1, 0),
  'disbursement-voucher': () => createItemRowDisbursement('', '', 0),
  'reimbursement-form': () => createItemRowReimbursement('', '', '', 0)
};

/* ==========================================================================
   NUMBER TO WORDS CONVERTER
   ========================================================================== */

function numberToWords(number) {
  if (number === 0) return 'Zero';
  
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 
                'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const scales = ['', 'Thousand', 'Million', 'Billion'];

  function convertGroup(num) {
    let word = '';
    if (num >= 100) {
      word += ones[Math.floor(num / 100)] + ' Hundred ';
      num %= 100;
    }
    if (num >= 20) {
      word += tens[Math.floor(num / 10)] + ' ';
      num %= 10;
    }
    if (num > 0) {
      word += ones[num] + ' ';
    }
    return word.trim();
  }

  // Handle decimals (cents)
  const parts = number.toString().split('.');
  let mainNumber = parseInt(parts[0], 10);
  let decimalValue = parts[1] ? parseInt(parts[1].substring(0, 2), 10) : 0;
  if (parts[1] && parts[1].length === 1) decimalValue *= 10; // e.g. .5 to 50 cents

  let words = '';
  let scaleIndex = 0;

  if (mainNumber === 0) {
    words = 'Zero';
  } else {
    while (mainNumber > 0) {
      let group = mainNumber % 1000;
      if (group > 0) {
        let groupWords = convertGroup(group);
        words = groupWords + (scales[scaleIndex] ? ' ' + scales[scaleIndex] : '') + ' ' + words;
      }
      mainNumber = Math.floor(mainNumber / 1000);
      scaleIndex++;
    }
    words = words.trim();
  }

  // Append currency text
  const currency = document.getElementById('ar-currency') ? document.getElementById('ar-currency').value : 'PHP';
  let currencySuffix = 'Pesos';
  let centsSuffix = 'Centavos';

  if (currency === 'USD') {
    currencySuffix = 'Dollars';
    centsSuffix = 'Cents';
  } else if (currency === 'EUR') {
    currencySuffix = 'Euros';
    centsSuffix = 'Cents';
  } else if (currency === 'GBP') {
    currencySuffix = 'Pounds';
    centsSuffix = 'Pence';
  }

  if (decimalValue > 0) {
    let decimalWords = convertGroup(decimalValue);
    return `${words} ${currencySuffix} and ${decimalWords} ${centsSuffix} Only`;
  } else {
    return `${words} ${currencySuffix} Only`;
  }
}

/* ==========================================================================
   INITIALIZATION & TAB SWITCHING
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // Set default dates
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('or-date').value = today;
  document.getElementById('ar-date').value = today;
  document.getElementById('dv-date').value = today;
  document.getElementById('rr-date').value = today;
  
  // Datetime-local for digital receipt
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  document.getElementById('cr-date').value = now.toISOString().slice(0, 16);

  // Set up events
  initTabs();
  initZoom();
  initDynamicRows();
  initSync();
  initActions();
  initTheme();
  
  // Load drafts
  renderHistory();
  
  // Load default layout template
  loadSampleData();
});

function initTabs() {
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      
      activeType = tab.getAttribute('data-type');
      
      // Toggle form panels
      document.querySelectorAll('.receipt-form').forEach(f => f.classList.remove('active'));
      document.getElementById(`form-${activeType}`).classList.add('active');
      
      // Toggle preview canvases
      document.querySelectorAll('.receipt-preview-box').forEach(p => p.classList.remove('active'));
      document.getElementById(`preview-${activeType}`).classList.add('active');
      
      updatePreview();
    });
  });
}

/* ==========================================================================
   ZOOM ENGINE
   ========================================================================== */

function initZoom() {
  const canvas = document.getElementById('receipt-canvas');
  const zoomIn = document.getElementById('zoom-in');
  const zoomOut = document.getElementById('zoom-out');
  const zoomVal = document.getElementById('zoom-val');

  zoomIn.addEventListener('click', () => {
    if (zoomScale < 1.5) {
      zoomScale += 0.1;
      applyZoom();
    }
  });

  zoomOut.addEventListener('click', () => {
    if (zoomScale > 0.6) {
      zoomScale -= 0.1;
      applyZoom();
    }
  });

  function applyZoom() {
    canvas.style.transform = `scale(${zoomScale})`;
    zoomVal.textContent = `${Math.round(zoomScale * 100)}%`;
  }
}

/* ==========================================================================
   DYNAMIC LINE ITEMS
   ========================================================================== */

function initDynamicRows() {
  // OR Add Item
  document.getElementById('or-add-item-btn').addEventListener('click', () => {
    const list = document.getElementById('or-items-list');
    list.appendChild(createItemRowOfficial('', 1, 0));
    bindItemRowEvents();
    updatePreview();
  });

  // DV Add Line
  document.getElementById('dv-add-item-btn').addEventListener('click', () => {
    const list = document.getElementById('dv-items-list');
    list.appendChild(createItemRowDisbursement('', '', 0));
    bindItemRowEvents();
    updatePreview();
  });

  // RR Add Expense
  document.getElementById('rr-add-item-btn').addEventListener('click', () => {
    const list = document.getElementById('rr-items-list');
    list.appendChild(createItemRowReimbursement('', '', '', 0));
    bindItemRowEvents();
    updatePreview();
  });
}

// 1. OR Line Item Node
function createItemRowOfficial(desc = '', qty = 1, price = 0) {
  const div = document.createElement('div');
  div.className = 'item-row or-item-row';
  div.innerHTML = `
    <input type="text" class="item-desc" placeholder="Item Description" value="${desc}">
    <input type="number" class="item-qty" placeholder="Qty" value="${qty}" min="1">
    <input type="number" class="item-price" placeholder="Price" value="${price}" step="0.01" min="0">
    <button type="button" class="btn-remove-item">&times;</button>
  `;
  return div;
}

// 2. DV Line Item Node
function createItemRowDisbursement(code = '', desc = '', amount = 0) {
  const div = document.createElement('div');
  div.className = 'item-row dv-item-row';
  div.innerHTML = `
    <input type="text" class="item-code" placeholder="Acct Code" value="${code}">
    <input type="text" class="item-desc" placeholder="Particulars / Explanation" value="${desc}">
    <input type="number" class="item-price" placeholder="Amount" value="${amount}" step="0.01" min="0">
    <button type="button" class="btn-remove-item">&times;</button>
  `;
  return div;
}

// 3. RR Line Item Node
function createItemRowReimbursement(date = '', desc = '', ref = '', amount = 0) {
  const div = document.createElement('div');
  div.className = 'item-row rr-item-row';
  if (!date) date = new Date().toISOString().split('T')[0];
  div.innerHTML = `
    <input type="date" class="item-qty" style="flex:1.2;" value="${date}">
    <input type="text" class="item-desc" placeholder="Expense Description" value="${desc}">
    <input type="text" class="item-code" placeholder="Receipt #" value="${ref}">
    <input type="number" class="item-price" placeholder="Amount" value="${amount}" step="0.01" min="0">
    <button type="button" class="btn-remove-item">&times;</button>
  `;
  return div;
}

function bindItemRowEvents() {
  document.querySelectorAll('.btn-remove-item').forEach(btn => {
    // Prevent duplicate listeners
    btn.onclick = (e) => {
      const row = e.target.parentElement;
      const list = row.parentElement;
      row.remove();
      updatePreview();
    };
  });

  // Bind change calculations to textfields in item lists
  document.querySelectorAll('.items-list input').forEach(input => {
    input.oninput = () => {
      updatePreview();
    };
  });
}

/* ==========================================================================
   SYNCHRONIZATION & REAL-TIME PREVIEW UPDATE
   ========================================================================== */

function initSync() {
  // Bind inputs on keypress/change
  const inputs = document.querySelectorAll('.form-container input, .form-container textarea, .form-container select');
  inputs.forEach(input => {
    input.addEventListener('input', () => {
      updatePreview();
    });
    input.addEventListener('change', () => {
      updatePreview();
    });
  });

  // Acknowledgement Currency Suffix triggers custom updates
  const arCurrency = document.getElementById('ar-currency');
  arCurrency.addEventListener('change', () => {
    const symbolMap = { PHP: '₱', USD: '$', EUR: '€', GBP: '£' };
    document.getElementById('view-ar-currency-symbol').innerText = symbolMap[arCurrency.value] || '₱';
    updatePreview();
  });

  // GCash Random Ref Generator
  document.getElementById('cr-gen-ref-btn').addEventListener('click', () => {
    const prefix = document.getElementById('cr-method').value === 'GCash' ? 'Ref 502' : 'TXN-';
    const rand = Math.floor(100000000 + Math.random() * 900000000);
    document.getElementById('cr-ref-number').value = prefix + rand;
    updatePreview();
  });

  // Collection style toggler
  document.getElementById('cr-style-select').addEventListener('change', (e) => {
    const digitalBox = document.getElementById('cr-digital-theme-box');
    const classicBox = document.getElementById('cr-classic-theme-box');
    if (e.target.value === 'digital') {
      digitalBox.style.display = 'block';
      classicBox.style.display = 'none';
    } else {
      digitalBox.style.display = 'none';
      classicBox.style.display = 'block';
    }
  });
}

function formatCurrency(val, code = 'PHP') {
  const symbols = { PHP: '₱', USD: '$', EUR: '€', GBP: '£' };
  const symbol = symbols[code] || '₱';
  return `${symbol}${parseFloat(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function updatePreview() {
  if (activeType === 'official-receipt') {
    updateOfficialReceiptPreview();
  } else if (activeType === 'acknowledgement-receipt') {
    updateAcknowledgementReceiptPreview();
  } else if (activeType === 'collection-receipt') {
    updateCollectionReceiptPreview();
  } else if (activeType === 'disbursement-voucher') {
    updateDisbursementVoucherPreview();
  } else if (activeType === 'reimbursement-form') {
    updateReimbursementPreview();
  }
}

// 1. Update Official Receipt
function updateOfficialReceiptPreview() {
  document.getElementById('view-or-vendor-name').innerText = document.getElementById('or-vendor-name').value || 'VENDOR NAME';
  document.getElementById('view-or-vendor-address').innerText = document.getElementById('or-vendor-address').value || 'Vendor Address';
  document.getElementById('view-or-vendor-tin').innerText = document.getElementById('or-vendor-tin').value || '000-000-000-000';
  document.getElementById('view-or-vendor-phone').innerText = document.getElementById('or-vendor-phone').value || '+00 000 000 0000';
  document.getElementById('view-or-number').innerText = document.getElementById('or-number').value || 'OR-000000';
  
  const dateVal = document.getElementById('or-date').value;
  document.getElementById('view-or-date').innerText = dateVal ? new Date(dateVal).toLocaleDateString('en-US', {year: 'numeric', month: '2-digit', day: '2-digit'}) : 'MM/DD/YYYY';
  document.getElementById('view-or-payment-method').innerText = document.getElementById('or-payment-method').value.toUpperCase();
  
  document.getElementById('view-or-buyer-name').innerText = document.getElementById('or-buyer-name').value || 'Buyer Name';
  document.getElementById('view-or-buyer-tin').innerText = document.getElementById('or-buyer-tin').value || 'N/A';
  document.getElementById('view-or-buyer-style').innerText = document.getElementById('or-buyer-style').value || 'N/A';

  // Item List & Calculations
  const rows = document.querySelectorAll('.or-item-row');
  const tbody = document.getElementById('view-or-items');
  tbody.innerHTML = '';
  
  let subtotal = 0;
  
  rows.forEach(row => {
    const desc = row.querySelector('.item-desc').value || 'Item/Service';
    const qty = parseInt(row.querySelector('.item-qty').value, 10) || 0;
    const price = parseFloat(row.querySelector('.item-price').value) || 0;
    const total = qty * price;
    subtotal += total;

    if (qty > 0) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td align="left">${qty}x ${desc}</td>
        <td align="right">${price.toFixed(2)}</td>
        <td align="right">${total.toFixed(2)}</td>
      `;
      tbody.appendChild(tr);
    }
  });

  const vatRate = parseFloat(document.getElementById('or-vat-rate').value) || 0;
  const isVatInclusive = document.getElementById('or-vat-inclusive').checked;
  
  let vatable = 0;
  let vat = 0;
  let grandTotal = 0;

  if (isVatInclusive) {
    grandTotal = subtotal;
    vatable = grandTotal / (1 + (vatRate / 100));
    vat = grandTotal - vatable;
  } else {
    vatable = subtotal;
    vat = vatable * (vatRate / 100);
    grandTotal = vatable + vat;
  }

  document.getElementById('view-or-subtotal').innerText = formatCurrency(subtotal);
  document.getElementById('view-or-vat').innerText = formatCurrency(vat);
  document.getElementById('view-or-total').innerText = formatCurrency(grandTotal);
  document.getElementById('view-or-vatable').innerText = formatCurrency(vatable);
  
  // Timestamp
  const now = new Date();
  document.getElementById('view-or-sys-time').innerText = `Generated: ${now.toLocaleDateString()} ${now.toLocaleTimeString()}`;
}

// 2. Update Acknowledgement Receipt
function updateAcknowledgementReceiptPreview() {
  document.getElementById('view-ar-number').innerText = document.getElementById('ar-number').value || 'AR-00000';
  
  const dateVal = document.getElementById('ar-date').value;
  document.getElementById('view-ar-date').innerText = dateVal ? new Date(dateVal).toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric'}) : 'Date';
  
  const amount = parseFloat(document.getElementById('ar-amount').value) || 0;
  const currency = document.getElementById('ar-currency').value;
  
  document.getElementById('view-ar-amount').innerText = amount.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  
  const words = amount > 0 ? numberToWords(amount) : 'Zero Amount';
  document.getElementById('ar-amount-words').value = words;
  document.getElementById('view-ar-amount-words').innerText = words;

  document.getElementById('view-ar-received-from').innerText = document.getElementById('ar-received-from').value || '________________';
  document.getElementById('view-ar-purpose').innerText = document.getElementById('ar-purpose').value || '________________';
  document.getElementById('view-ar-received-by').innerText = document.getElementById('ar-received-by').value || 'Receiver Name';
  document.getElementById('view-ar-received-by-title').innerText = document.getElementById('ar-received-by-title').value || 'Representative';

  // Signature line layout
  const sigStyle = document.getElementById('ar-signature-line').value;
  const sigText = document.getElementById('ar-sig-text');
  const sigGraphic = document.getElementById('view-ar-sig-graphic');
  
  if (sigStyle === 'none') {
    sigGraphic.style.borderBottom = '1px solid #1a1a1a';
    sigText.innerText = '';
  } else {
    sigGraphic.style.borderBottom = '1px solid #1a1a1a';
    sigText.innerText = document.getElementById('ar-received-by').value || 'Signature';
    sigText.className = sigStyle === 'classic' ? 'fake-signature signature-classic' : 'fake-signature signature-modern';
  }
}

// 3. Update Collection Receipt
function updateCollectionReceiptPreview() {
  const amount = parseFloat(document.getElementById('cr-amount').value) || 0;
  const currency = 'PHP';
  const formattedAmt = amount.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  
  // Date time formatting
  const dateVal = document.getElementById('cr-date').value;
  const dateObj = dateVal ? new Date(dateVal) : new Date();
  const dateStr = dateObj.toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric'}) + ' - ' + dateObj.toLocaleTimeString('en-US', {hour: '2-digit', minute:'2-digit'});
  const classicDateStr = dateObj.toLocaleDateString('en-US', {year: 'numeric', month: '2-digit', day: '2-digit'});

  const ref = document.getElementById('cr-ref-number').value || 'N/A';
  const status = document.getElementById('cr-status').value;
  const receiver = document.getElementById('cr-receiver').value || 'Merchant';
  const payer = document.getElementById('cr-payer').value || 'Sender';
  const purpose = document.getElementById('cr-purpose').value || 'Payment';
  const method = document.getElementById('cr-method').value;

  // Digital Screen Card Update
  document.getElementById('view-cr-status').innerText = status === 'Success' ? 'Transaction Successful' : `Transaction ${status}`;
  const statusIcon = document.querySelector('.status-icon');
  statusIcon.className = 'status-icon';
  if (status === 'Success') {
    statusIcon.classList.add('success-icon');
    statusIcon.innerHTML = '✓';
  } else if (status === 'Pending') {
    statusIcon.classList.add('warning-icon');
    statusIcon.innerHTML = '⏳';
    statusIcon.style.backgroundColor = '#f59e0b';
    statusIcon.style.color = '#fff';
  } else {
    statusIcon.classList.add('danger-icon');
    statusIcon.innerHTML = '✗';
    statusIcon.style.backgroundColor = '#ef4444';
    statusIcon.style.color = '#fff';
  }

  document.querySelector('.wallet-timestamp').innerText = dateStr;
  document.getElementById('view-cr-amount').innerText = formattedAmt;
  document.getElementById('view-cr-method').innerText = method;
  document.getElementById('view-cr-ref-number').innerText = ref;
  document.getElementById('view-cr-receiver').innerText = receiver;
  document.getElementById('view-cr-payer').innerText = payer;
  document.getElementById('view-cr-purpose').innerText = purpose;

  // Classic Slip Update
  document.getElementById('view-cr-classic-ref').innerText = ref;
  document.getElementById('view-cr-classic-date').innerText = classicDateStr;
  document.getElementById('view-cr-classic-method').innerText = method;
  document.getElementById('view-cr-classic-payer').innerText = payer;
  document.getElementById('view-cr-classic-amount').innerText = formatCurrency(amount);
  document.getElementById('view-cr-classic-purpose').innerText = purpose;
  document.getElementById('view-cr-classic-receiver').innerText = receiver;
}

// 4. Update Disbursement Voucher
function updateDisbursementVoucherPreview() {
  document.getElementById('view-dv-number').innerText = document.getElementById('dv-number').value || 'DV-0000';
  
  const dateVal = document.getElementById('dv-date').value;
  document.getElementById('view-dv-date').innerText = dateVal ? new Date(dateVal).toLocaleDateString('en-US', {year: 'numeric', month: '2-digit', day: '2-digit'}) : 'MM/DD/YYYY';
  
  document.getElementById('view-dv-payee').innerText = document.getElementById('dv-payee').value || 'Payee Name';
  document.getElementById('view-dv-project').innerText = document.getElementById('dv-project').value || 'General Project';

  // Details Breakdown table
  const rows = document.querySelectorAll('.dv-item-row');
  const tbody = document.getElementById('view-dv-items');
  tbody.innerHTML = '';
  
  let totalDisbursement = 0;
  
  rows.forEach(row => {
    const code = row.querySelector('.item-code').value || '---';
    const desc = row.querySelector('.item-desc').value || 'Item / Particulars';
    const amount = parseFloat(row.querySelector('.item-price').value) || 0;
    totalDisbursement += amount;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${code}</td>
      <td>${desc}</td>
      <td class="text-right">${formatCurrency(amount)}</td>
    `;
    tbody.appendChild(tr);
  });

  // Empty placeholder row if empty
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="3" align="center" style="color: #94a3b8; font-style: italic;">No lines defined. Click + Add Line</td></tr>`;
  }

  document.getElementById('view-dv-total').innerText = formatCurrency(totalDisbursement);
  document.getElementById('view-dv-prepared-by').innerText = document.getElementById('dv-prepared-by').value || '________________';
  document.getElementById('view-dv-approved-by').innerText = document.getElementById('dv-approved-by').value || '________________';
  document.getElementById('view-dv-received-by').innerText = document.getElementById('dv-received-by').value || '________________';
}

// 5. Update Reimbursement Form
function updateReimbursementPreview() {
  document.getElementById('view-rr-claimant').innerText = document.getElementById('rr-claimant').value || 'Claimant Name';
  
  const dateVal = document.getElementById('rr-date').value;
  document.getElementById('view-rr-date').innerText = dateVal ? new Date(dateVal).toLocaleDateString('en-US', {year: 'numeric', month: '2-digit', day: '2-digit'}) : 'MM/DD/YYYY';
  
  document.getElementById('view-rr-number').innerText = document.getElementById('rr-number').value || 'REQ-0000';
  document.getElementById('view-rr-purpose').innerText = document.getElementById('rr-purpose').value || 'Expense Details';

  // Items table
  const rows = document.querySelectorAll('.rr-item-row');
  const tbody = document.getElementById('view-rr-items');
  tbody.innerHTML = '';
  
  let totalReimbursement = 0;
  
  rows.forEach(row => {
    const dateVal = row.querySelector('.item-qty').value;
    const formattedDate = dateVal ? new Date(dateVal).toLocaleDateString('en-US', {year: 'numeric', month: '2-digit', day: '2-digit'}) : 'MM/DD/YYYY';
    const desc = row.querySelector('.item-desc').value || 'Expense Item';
    const ref = row.querySelector('.item-code').value || 'N/A';
    const amount = parseFloat(row.querySelector('.item-price').value) || 0;
    totalReimbursement += amount;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${formattedDate}</td>
      <td>${desc}</td>
      <td>${ref}</td>
      <td class="text-right">${formatCurrency(amount)}</td>
    `;
    tbody.appendChild(tr);
  });

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" align="center" style="color: #94a3b8; font-style: italic;">No items defined. Click + Add Expense</td></tr>`;
  }

  document.getElementById('view-rr-total').innerText = formatCurrency(totalReimbursement);
  document.getElementById('view-rr-claimant-sig').innerText = document.getElementById('rr-claimant').value || 'Claimant';
  document.getElementById('view-rr-verified-by').innerText = document.getElementById('rr-verified-by').value || '________________';
  document.getElementById('view-rr-approved-by').innerText = document.getElementById('rr-approved-by').value || '________________';

  // Attachments mapping
  const attachText = document.getElementById('rr-attachments').value;
  const attachDiv = document.getElementById('view-rr-attachments');
  attachDiv.innerHTML = '';
  
  if (attachText.trim()) {
    const list = attachText.split(',').map(s => s.trim()).filter(Boolean);
    list.forEach(item => {
      const chip = document.createElement('div');
      chip.className = 'attachment-chip';
      chip.innerHTML = `📎 <span>${item}</span>`;
      attachDiv.appendChild(chip);
    });
  } else {
    attachDiv.innerHTML = `<span style="font-size: 11px; color: #94a3b8; font-style: italic;">No reference receipts specified.</span>`;
  }
}

/* ==========================================================================
   SAMPLE DATA GENERATOR
   ========================================================================== */

const sampleData = {
  'official-receipt': {
    inputs: {
      'or-vendor-name': 'Brotherhood of Medical Scholars',
      'or-number': 'OR-2026-98124',
      'or-vendor-address': 'Pamantasan ng Lungsod ng Maynila, General Luna cor. Muralla St., Intramuros, Manila',
      'or-vendor-tin': 'PLM Accredited Student Organization',
      'or-vendor-phone': 'N/A',
      'or-payment-method': 'GCash',
      'or-buyer-name': 'Jane Connor',
      'or-buyer-tin': '987-654-321-000',
      'or-buyer-style': 'Medical Student / Member',
      'or-vat-rate': '0',
      'or-vat-inclusive': true
    },
    items: [
      { type: 'or', desc: 'BMS Membership Stethoscope Badge', qty: 1, price: 250 },
      { type: 'or', desc: 'Official Organization Polo Shirt', qty: 1, price: 450 },
      { type: 'or', desc: 'Medical Seminar Registration Fee', qty: 1, price: 300 }
    ]
  },
  'acknowledgement-receipt': {
    inputs: {
      'ar-number': 'AR-2026-8801',
      'ar-received-from': 'Sarah Jenkins',
      'ar-amount': '15000.00',
      'ar-currency': 'PHP',
      'ar-purpose': 'Sponsorship for BMS Medical Mission Event 2026',
      'ar-received-by': 'Ronaldo Garcia',
      'ar-received-by-title': 'Treasurer, BMS',
      'ar-signature-line': 'classic'
    }
  },
  'collection-receipt': {
    inputs: {
      'cr-style-select': 'digital',
      'cr-ref-number': 'Ref 502883019',
      'cr-status': 'Success',
      'cr-payer': 'David Lim',
      'cr-amount': '500.00',
      'cr-method': 'GCash',
      'cr-purpose': 'BMS Semestral Organization Dues',
      'cr-receiver': 'Brotherhood of Medical Scholars'
    }
  },
  'disbursement-voucher': {
    inputs: {
      'dv-number': 'DV-2026-105',
      'dv-payee': 'Arthur Pendragon',
      'dv-project': 'PLM Community Outreach Medical Mission',
      'dv-prepared-by': 'Guinevere Smith',
      'dv-approved-by': 'President, BMS',
      'dv-received-by': 'Arthur Pendragon'
    },
    items: [
      { type: 'dv', code: 'MED-101', desc: 'Purchasing of surgical masks & gloves', price: 2500 },
      { type: 'dv', code: 'MED-102', desc: 'Emergency medical medicines list', price: 15000 },
      { type: 'dv', code: 'ADM-201', desc: 'Printing of volunteer certificates', price: 1500 }
    ]
  },
  'reimbursement-form': {
    inputs: {
      'rr-number': 'RR-2026-55',
      'rr-claimant': 'Peter Parker',
      'rr-purpose': 'Out-of-pocket expenses for BMS Seminar Food',
      'rr-attachments': 'Official Receipt #OR-98124, Bakery Receipt #OR-331',
      'rr-verified-by': 'Mary Jane Watson',
      'rr-approved-by': 'J. Jonah Jameson'
    },
    items: [
      { type: 'rr', date: '2026-06-01', desc: 'Volunteer snacks (Pan de Manila)', code: 'OR-331', price: 1200 },
      { type: 'rr', date: '2026-06-01', desc: 'Custom sound system wire adapter', code: 'OR-98124', price: 450 }
    ]
  }
};

function loadSampleData() {
  const sample = sampleData[activeType];
  if (!sample) return;

  // Clear current dynamic rows list
  const activeForm = document.getElementById(`form-${activeType}`);
  const lists = activeForm.querySelectorAll('.items-list');
  lists.forEach(l => l.innerHTML = '');

  // Populate basic inputs
  for (const [id, value] of Object.entries(sample.inputs)) {
    const el = document.getElementById(id);
    if (el) {
      if (el.type === 'checkbox') {
        el.checked = value;
      } else {
        el.value = value;
      }
    }
  }

  // Populate sub items if present
  if (sample.items) {
    const list = activeForm.querySelector('.items-list');
    sample.items.forEach(item => {
      let row;
      if (item.type === 'or') {
        row = createItemRowOfficial(item.desc, item.qty, item.price);
      } else if (item.type === 'dv') {
        row = createItemRowDisbursement(item.code, item.desc, item.price);
      } else if (item.type === 'rr') {
        row = createItemRowReimbursement(item.date, item.desc, item.code, item.price);
      }
      if (row) list.appendChild(row);
    });
  }

  // Special triggers
  if (activeType === 'collection-receipt') {
    // GCash vs Classic style box toggle
    const select = document.getElementById('cr-style-select');
    const event = new Event('change');
    select.dispatchEvent(event);
  }

  bindItemRowEvents();
  updatePreview();
  showToast("Sample data loaded successfully.");
}

function clearForm() {
  const activeForm = document.getElementById(`form-${activeType}`);
  
  // Clear inputs
  activeForm.querySelectorAll('input:not([type="button"]):not([type="checkbox"]):not([type="date"]):not([type="datetime-local"]):not(#or-vat-rate)').forEach(i => i.value = '');
  activeForm.querySelectorAll('textarea').forEach(i => i.value = '');
  
  // Clear lists
  activeForm.querySelectorAll('.items-list').forEach(l => l.innerHTML = '');
  
  // Defaults
  if (activeType === 'official-receipt') {
    document.getElementById('or-vat-rate').value = '12';
    document.getElementById('or-vat-inclusive').checked = true;
  }
  
  updatePreview();
  showToast("Form cleared.");
}

/* ==========================================================================
   IMPORT & EXPORT ENGINES
   ========================================================================== */

function exportData() {
  const data = getFormData();
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `receipt-${activeType}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Data exported successfully.");
}

function getFormData() {
  const data = {
    type: activeType,
    inputs: {},
    items: []
  };

  const activeForm = document.getElementById(`form-${activeType}`);
  activeForm.querySelectorAll('input, select, textarea').forEach(el => {
    if (el.id && el.type !== 'button' && el.type !== 'file') {
      if (el.type === 'checkbox') {
        data.inputs[el.id] = el.checked;
      } else {
        data.inputs[el.id] = el.value;
      }
    }
  });

  // Extract table rows
  if (activeType === 'official-receipt') {
    activeForm.querySelectorAll('.or-item-row').forEach(row => {
      data.items.push({
        desc: row.querySelector('.item-desc').value,
        qty: parseInt(row.querySelector('.item-qty').value, 10) || 0,
        price: parseFloat(row.querySelector('.item-price').value) || 0
      });
    });
  } else if (activeType === 'disbursement-voucher') {
    activeForm.querySelectorAll('.dv-item-row').forEach(row => {
      data.items.push({
        code: row.querySelector('.item-code').value,
        desc: row.querySelector('.item-desc').value,
        price: parseFloat(row.querySelector('.item-price').value) || 0
      });
    });
  } else if (activeType === 'reimbursement-form') {
    activeForm.querySelectorAll('.rr-item-row').forEach(row => {
      data.items.push({
        date: row.querySelectorAll('input')[0].value,
        desc: row.querySelector('.item-desc').value,
        code: row.querySelector('.item-code').value,
        price: parseFloat(row.querySelector('.item-price').value) || 0
      });
    });
  }

  return data;
}

function importData(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const data = JSON.parse(evt.target.result);
      if (!data.type || !data.inputs) {
        alert("Invalid receipt schema.");
        return;
      }

      // Switch to correct tab
      const tabBtn = document.querySelector(`.tab-btn[data-type="${data.type}"]`);
      if (tabBtn) {
        tabBtn.click();
      }

      // Load basic inputs
      for (const [id, value] of Object.entries(data.inputs)) {
        const el = document.getElementById(id);
        if (el) {
          if (el.type === 'checkbox') {
            el.checked = value;
          } else {
            el.value = value;
          }
        }
      }

      // Populate list items
      const activeForm = document.getElementById(`form-${activeType}`);
      const list = activeForm.querySelector('.items-list');
      if (list && data.items) {
        list.innerHTML = '';
        data.items.forEach(item => {
          let row;
          if (activeType === 'official-receipt') {
            row = createItemRowOfficial(item.desc, item.qty, item.price);
          } else if (activeType === 'disbursement-voucher') {
            row = createItemRowDisbursement(item.code, item.desc, item.price);
          } else if (activeType === 'reimbursement-form') {
            row = createItemRowReimbursement(item.date, item.desc, item.code, item.price);
          }
          if (row) list.appendChild(row);
        });
      }

      if (activeType === 'collection-receipt') {
        const select = document.getElementById('cr-style-select');
        const changeEvent = new Event('change');
        select.dispatchEvent(changeEvent);
      }

      bindItemRowEvents();
      updatePreview();
      showToast("Data imported successfully.");
    } catch (err) {
      alert("Error parsing file: " + err.message);
    }
  };
  reader.readAsText(file);
}

/* ==========================================================================
   LOCAL HISTORY STORAGE
   ========================================================================== */

function saveDraftToHistory() {
  const data = getFormData();
  const title = getDraftTitle(data);
  const time = new Date().toLocaleString();
  
  let history = JSON.parse(localStorage.getItem(historyKey)) || [];
  
  // Clean duplicates of same type and ID/number
  history = history.filter(item => !(item.data.type === data.type && getDraftId(item.data) === getDraftId(data)));

  history.unshift({
    title: title,
    timestamp: time,
    data: data
  });

  // Limit history items to 8 items
  if (history.length > 8) history.pop();

  localStorage.setItem(historyKey, JSON.stringify(history));
  renderHistory();
}

function getDraftId(data) {
  if (data.type === 'official-receipt') return data.inputs['or-number'];
  if (data.type === 'acknowledgement-receipt') return data.inputs['ar-number'];
  if (data.type === 'collection-receipt') return data.inputs['cr-ref-number'];
  if (data.type === 'disbursement-voucher') return data.inputs['dv-number'];
  if (data.type === 'reimbursement-form') return data.inputs['rr-number'];
  return '';
}

function getDraftTitle(data) {
  const types = {
    'official-receipt': 'OR',
    'acknowledgement-receipt': 'AR',
    'collection-receipt': 'Collection',
    'disbursement-voucher': 'Voucher',
    'reimbursement-form': 'Reimbursement'
  };
  const id = getDraftId(data) || 'Draft';
  return `${types[data.type]} - ${id}`;
}

function renderHistory() {
  const history = JSON.parse(localStorage.getItem(historyKey)) || [];
  const listEl = document.getElementById('history-list');
  listEl.innerHTML = '';

  if (history.length === 0) {
    listEl.innerHTML = `<li class="empty-history">No saved drafts yet.</li>`;
    return;
  }

  history.forEach((item, index) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span>${item.title}</span>
      <span class="history-item-meta">${item.timestamp.split(',')[0]}</span>
    `;
    li.addEventListener('click', () => {
      loadHistoryItem(index);
    });
    listEl.appendChild(li);
  });
}

function loadHistoryItem(index) {
  const history = JSON.parse(localStorage.getItem(historyKey)) || [];
  const item = history[index];
  if (!item) return;

  const data = item.data;
  
  // Trigger tab change
  const tabBtn = document.querySelector(`.tab-btn[data-type="${data.type}"]`);
  if (tabBtn) tabBtn.click();

  // Populate basic inputs
  for (const [id, value] of Object.entries(data.inputs)) {
    const el = document.getElementById(id);
    if (el) {
      if (el.type === 'checkbox') {
        el.checked = value;
      } else {
        el.value = value;
      }
    }
  }

  // Populate list items
  const activeForm = document.getElementById(`form-${activeType}`);
  const list = activeForm.querySelector('.items-list');
  if (list && data.items) {
    list.innerHTML = '';
    data.items.forEach(it => {
      let row;
      if (activeType === 'official-receipt') {
        row = createItemRowOfficial(it.desc, it.qty, it.price);
      } else if (activeType === 'disbursement-voucher') {
        row = createItemRowDisbursement(it.code, it.desc, it.price);
      } else if (activeType === 'reimbursement-form') {
        row = createItemRowReimbursement(it.date, it.desc, it.code, it.price);
      }
      if (row) list.appendChild(row);
    });
  }

  if (activeType === 'collection-receipt') {
    const select = document.getElementById('cr-style-select');
    const changeEvent = new Event('change');
    select.dispatchEvent(changeEvent);
  }

  bindItemRowEvents();
  updatePreview();
  showToast(`Loaded draft: ${item.title}`);
}

/* ==========================================================================
   ACTIONS PANEL
   ========================================================================== */

function initActions() {
  document.getElementById('btn-print').addEventListener('click', () => {
    saveDraftToHistory();
    // Reset zoom before printing so browser prints at 100% scale
    const originalScale = zoomScale;
    zoomScale = 1.0;
    document.getElementById('receipt-canvas').style.transform = 'scale(1.0)';
    document.getElementById('zoom-val').textContent = '100%';
    
    // Print window
    window.print();
    
    // Restore zoom scale
    zoomScale = originalScale;
    document.getElementById('receipt-canvas').style.transform = `scale(${zoomScale})`;
    document.getElementById('zoom-val').textContent = `${Math.round(zoomScale * 100)}%`;
  });

  document.getElementById('btn-load-sample').addEventListener('click', loadSampleData);
  document.getElementById('btn-clear').addEventListener('click', clearForm);
  document.getElementById('btn-export').addEventListener('click', exportData);
  document.getElementById('btn-import').addEventListener('change', importData);
}

/* ==========================================================================
   THEME TOGGLER
   ========================================================================== */

function initTheme() {
  const toggleBtn = document.getElementById('theme-toggle-btn');
  toggleBtn.addEventListener('click', () => {
    const body = document.body;
    if (body.classList.contains('dark-theme')) {
      body.classList.remove('dark-theme');
      toggleBtn.innerText = '☀️ Light Mode';
    } else {
      body.classList.add('dark-theme');
      toggleBtn.innerText = '🌙 Dark Mode';
    }
  });
}

/* ==========================================================================
   TOAST CONTROLLER
   ========================================================================== */

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.innerText = msg;
  toast.classList.add('show');
  
  setTimeout(() => {
    toast.classList.remove('show');
  }, 2500);
}
