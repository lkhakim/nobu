const express = require('express');
const router  = express.Router();
const QRCode  = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const { getTimestamp } = require('../security');
const { validateHeaders } = require('../middleware');
const {
  validateToken,
  generateRefNo,
  storeTransaction,
  findTransaction,
  checkAndMarkExternalId,
} = require('../store');

// ─── QRIS MPM String Builder (EMV TLV format simplified) ─────────────────────
function buildQrisString({ merchantId, subMerchantId, storeId, terminalId, amount, currency, trxId }) {
  // Simplified QRIS static + dynamic MPM construction
  const qrisStr = [
    '000201',                       // Payload Format Indicator
    '010212',                       // POI method: Dynamic (12)
    `26${pad2(51 + merchantId.length)}0015ID.CO.NOBUBANK.WWW01${merchantId.length.toString().padStart(2, '0')}${merchantId}`,
    `5204${subMerchantId || '0000'}`,
    `5303${currency || '360'}`,
    amount ? `5406${amount.padStart(6, '0')}` : '',
    '5802ID',
    `5913${(storeId || 'NOBUSTORE').substring(0, 13).padEnd(13)}`,
    `6013${(terminalId || 'JAKARTA').substring(0, 13)}`,
    `62${pad2(20 + trxId.length)}0703${trxId.length.toString().padStart(2, '0')}${trxId}`,
    '6304',
  ].filter(Boolean).join('');
  // Append CRC (simplified)
  return qrisStr + calcCRC(qrisStr);
}

function pad2(n) { return String(n).padStart(2, '0'); }

function calcCRC(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) crc = (crc << 1) ^ 0x1021;
      else crc <<= 1;
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// ─── Handlers ─────────────────────────────────────────────────────────────────

async function handleGenerate(req, res) {
  const ts = getTimestamp();
  const externalId = req.headers['x-external-id'];

  // Header validation
  const headerErr = validateHeaders(req);
  if (headerErr) return res.status(headerErr.status).json({ responseCode: headerErr.responseCode, responseMessage: headerErr.responseMessage });

  // Duplicate External-ID check
  if (!checkAndMarkExternalId(externalId)) {
    return res.status(409).json({
      responseCode: '4090000',
      responseMessage: 'Conflict - X-EXTERNAL-ID already used',
    });
  }

  const {
    partnerReferenceNo, amount, merchantId, subMerchantId,
    storeId, terminalId, validTime, additionalInfo,
  } = req.body;

  // Required field validation
  if (!partnerReferenceNo || !amount?.value || !merchantId) {
    return res.status(400).json({
      responseCode: '4000001',
      responseMessage: 'Bad Request - Mandatory field missing',
    });
  }

  const referenceNo = generateRefNo();
  const trxId = uuidv4().replace(/-/g, '').substring(0, 20);

  const qrisStr = buildQrisString({
    merchantId,
    subMerchantId: subMerchantId || '00000000000000',
    storeId: storeId || 'NOBUSTORE',
    terminalId: additionalInfo?.terminalId || terminalId || 'TRM001',
    amount: amount.value,
    currency: amount.currency || '360',
    trxId,
  });

  let qrImageUrl = null;
  try {
    qrImageUrl = await QRCode.toDataURL(qrisStr);
  } catch (e) {
    qrImageUrl = null;
  }

  const tx = {
    referenceNo,
    partnerReferenceNo,
    qrisString: qrisStr,
    amount,
    merchantId,
    status: 'PENDING',
    createdAt: ts,
    validTime: validTime || '300',
    additionalInfo: additionalInfo || {},
  };
  storeTransaction(tx);

  return res.status(200).json({
    responseCode: '2000000',
    responseMessage: 'Successful',
    referenceNo,
    partnerReferenceNo,
    qrContent: qrisStr,
    qrUrl: qrImageUrl,
    validTime: validTime || '300',
    additionalInfo: {},
  });
}

function handleCancel(req, res) {
  const headerErr = validateHeaders(req);
  if (headerErr) return res.status(headerErr.status).json({ responseCode: headerErr.responseCode, responseMessage: headerErr.responseMessage });

  const { originalReferenceNo, originalPartnerReferenceNo, cancelReason } = req.body;

  if (!originalReferenceNo && !originalPartnerReferenceNo) {
    return res.status(400).json({
      responseCode: '4000001',
      responseMessage: 'Bad Request - originalReferenceNo or originalPartnerReferenceNo required',
    });
  }

  const tx = findTransaction(originalReferenceNo, originalPartnerReferenceNo);
  if (!tx) {
    return res.status(404).json({
      responseCode: '4042619',
      responseMessage: 'Transaction Not Found',
    });
  }

  if (tx.status === 'PAID') {
    return res.status(409).json({
      responseCode: '4092519',
      responseMessage: 'Transaction Already Paid - Cannot Cancel',
    });
  }

  tx.status = 'CANCELLED';

  return res.status(200).json({
    responseCode: '2002300',
    responseMessage: 'Successful',
    originalReferenceNo: tx.referenceNo,
    originalPartnerReferenceNo: tx.partnerReferenceNo,
    cancellationReason: cancelReason || '',
    additionalInfo: {},
  });
}

function handleQuery(req, res) {
  const headerErr = validateHeaders(req);
  if (headerErr) return res.status(headerErr.status).json({ responseCode: headerErr.responseCode, responseMessage: headerErr.responseMessage });

  const { originalReferenceNo, originalPartnerReferenceNo, serviceCode } = req.body;

  if (!originalReferenceNo && !originalPartnerReferenceNo) {
    return res.status(400).json({
      responseCode: '4000001',
      responseMessage: 'Bad Request - originalReferenceNo or originalPartnerReferenceNo required',
    });
  }

  const tx = findTransaction(originalReferenceNo, originalPartnerReferenceNo);
  if (!tx) {
    return res.status(404).json({
      responseCode: '4042619',
      responseMessage: 'Transaction Not Found',
    });
  }

  return res.status(200).json({
    responseCode: '2005700',
    responseMessage: 'Successful',
    originalReferenceNo: tx.referenceNo,
    originalPartnerReferenceNo: tx.partnerReferenceNo,
    serviceCode: serviceCode || '47',
    transactionDate: tx.createdAt,
    amount: tx.amount,
    feeAmount: { value: '0', currency: '360' },
    paidTime: tx.paidAt || null,
    referenceNo: tx.referenceNo,
    transactionStatus: tx.status,
    additionalInfo: tx.additionalInfo || {},
  });
}

function handleNotify(req, res) {
  const {
    originalReferenceNo,
    originalPartnerReferenceNo,
    latestTransactionStatus,
    amount,
    paidTime,
    additionalInfo,
  } = req.body;

  if (!originalReferenceNo || !latestTransactionStatus) {
    return res.status(400).json({
      responseCode: '4000001',
      responseMessage: 'Bad Request - Mandatory field missing',
    });
  }

  // Update the transaction in store if it exists
  const tx = findTransaction(originalReferenceNo, originalPartnerReferenceNo);
  if (tx) {
    tx.status = latestTransactionStatus;
    if (paidTime) tx.paidAt = paidTime;
  }

  console.log(`[NOTIFY] Transaction ${originalReferenceNo} status: ${latestTransactionStatus}`);

  return res.status(200).json({
    responseCode: '2000000',
    responseMessage: 'Successful',
    originalReferenceNo,
    latestTransactionStatus,
    additionalInfo: additionalInfo || {},
  });
}

async function handleQrImage(req, res) {
  const referenceNo = req.params.referenceNo;
  const tx = findTransaction(referenceNo);
  if (!tx) {
    return res.status(404).json({
      responseCode: '4040000',
      responseMessage: 'Transaction Not Found',
    });
  }
  try {
    const buffer = await QRCode.toBuffer(tx.qrisString, { type: 'png', width: 400, margin: 2 });
    res.type('png').send(buffer);
  } catch (e) {
    res.status(500).json({
      responseCode: '5000000',
      responseMessage: 'Failed to generate QR image',
    });
  }
}

// ─── Route registrations ──────────────────────────────────────────────────────

// Mock server paths
router.post('/dynamic-qris/generate', handleGenerate);
router.post('/dynamic-qris/cancel', handleCancel);
router.post('/dynamic-qris/query', handleQuery);
router.post('/dynamic-qris/notify', handleNotify);

// Swagger path aliases (swagger.yaml uses qr-mpm-* paths)
router.post('/qr-mpm-generate', handleGenerate);
router.post('/qr-mpm-cancel', handleCancel);
router.post('/qr-mpm-query', handleQuery);
router.post('/qr-mpm-notify', handleNotify);

// QR image endpoints (serve QR code as viewable PNG)
router.get('/dynamic-qris/qr-image/:referenceNo', handleQrImage);
router.get('/qr-mpm-qr-image/:referenceNo', handleQrImage);

module.exports = router;
