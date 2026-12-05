/**
 * GOOGLE APPS SCRIPT FOR SYNCING POS DATA
 * 
 * 1. Open a Google Sheet.
 * 2. Extensions > Apps Script.
 * 3. Paste this code.
 * 4. Deploy > New Deployment > Web App.
 * 5. Set "Who has access" to "Anyone".
 * 6. Copy the Web App URL for your .env file.
 */

function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);
    const action = params.action;
    const data = params.data;
    
    if (action === 'sync_sales') {
      return syncSales(data);
    }
    
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Unknown action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function syncSales(sales) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('Sales');
  
  if (!sheet) {
    sheet = ss.insertSheet('Sales');
    sheet.appendRow(['ID', 'Date', 'Total', 'Subtotal', 'Discount', 'Payment Method', 'Items']);
  }
  
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existingIds = new Set();
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      const idValues = sheet.getRange(1, 1, lastRow, 1).getValues();
      for (let i = 1; i < idValues.length; i++) {
        existingIds.add(String(idValues[i][0]));
      }
    }
    sales.forEach(sale => {
      if (existingIds.has(String(sale.id))) return;
      const itemsStr = JSON.stringify(sale.items);
      sheet.appendRow([
        sale.id,
        new Date(sale.createdAt).toISOString(),
        sale.total,
        sale.subtotal,
        sale.discountAmount,
        sale.paymentMethod,
        itemsStr
      ]);
      existingIds.add(String(sale.id));
    });
  } finally {
    lock.releaseLock();
  }
  
  return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  return ContentService.createTextOutput("Shine Thit Shop Management Sync Service is Online.")
    .setMimeType(ContentService.MimeType.TEXT);
}
