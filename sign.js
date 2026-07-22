const { generateTransactionSignature, generateB2BSignature } = require('./src/security');

const [,, type, ...rest] = process.argv;

if (type === 'b2b') {
  const [clientKey, ts, privKeyFile] = rest;
  const fs = require('fs');
  const pem = fs.readFileSync(privKeyFile, 'utf8');
  console.log(generateB2BSignature(clientKey, ts, pem));
} else if (type === 'tx') {
  const [method, endpoint, token, ts, secret] = rest;
  let body = '';
  process.stdin.on('data', d => body += d);
  process.stdin.on('end', () => {
    console.log(generateTransactionSignature(method, endpoint, token, body.trim(), ts, secret));
  });
} else {
  console.log('Usage:');
  console.log('  node sign.js tx <METHOD> <ENDPOINT> <TOKEN> <TIMESTAMP> <SECRET>  # pipe body to stdin');
  console.log('  node sign.js b2b <CLIENT_KEY> <TIMESTAMP> <PRIVKEY_FILE>');
}
