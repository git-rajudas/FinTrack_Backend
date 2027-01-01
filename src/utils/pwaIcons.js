const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c >>> 0;
}

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Generates a valid RGBA PNG buffer for the FinTrack emerald icon (zero dependencies)
 */
function generateFinTrackPng(size) {
    const stride = size * 4 + 1;
    const raw = Buffer.alloc(stride * size);

    for (let y = 0; y < size; y++) {
        const rowStart = y * stride;
        raw[rowStart] = 0; // PNG filter type: None
        const v = y / size;

        for (let x = 0; x < size; x++) {
            const u = x / size;
            const t = (u + v) * 0.5;

            // Emerald gradient background (#059669 -> #064e3b)
            let r = Math.round(5 + (6 - 5) * t);
            let g = Math.round(150 + (78 - 150) * t);
            let b = Math.round(105 + (59 - 105) * t);

            // White "F" letterform
            const inStem = u >= 168 / 512 && u <= 228 / 512 && v >= 136 / 512 && v <= 380 / 512;
            const inTopBar = u >= 168 / 512 && u <= 352 / 512 && v >= 136 / 512 && v <= 188 / 512;
            const inMidBar = u >= 168 / 512 && u <= 330 / 512 && v >= 248 / 512 && v <= 298 / 512;

            // Mint accent dot (#34d399)
            const dx = u - 356 / 512;
            const dy = v - 348 / 512;
            const inDot = (dx * dx + dy * dy) <= (28 / 512) * (28 / 512);

            if (inStem || inTopBar || inMidBar) {
                r = 255; g = 255; b = 255;
            } else if (inDot) {
                r = 52; g = 211; b = 153;
            }

            const px = rowStart + 1 + x * 4;
            raw[px] = r;
            raw[px + 1] = g;
            raw[px + 2] = b;
            raw[px + 3] = 255;
        }
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const idat = zlib.deflateSync(raw);

    return Buffer.concat([
        signature,
        makeChunk('IHDR', ihdr),
        makeChunk('IDAT', idat),
        makeChunk('IEND', Buffer.alloc(0))
    ]);
}

const iconCache = new Map();
function getIconPng(size) {
    if (!iconCache.has(size)) {
        iconCache.set(size, generateFinTrackPng(size));
    }
    return iconCache.get(size);
}

// Run directly from terminal to generate static PNG files inside public/ for Vercel
if (require.main === module) {
    const publicDir = path.join(process.cwd(), 'public');
    fs.mkdirSync(publicDir, { recursive: true });
    fs.writeFileSync(path.join(publicDir, 'icon-192.png'), getIconPng(192));
    fs.writeFileSync(path.join(publicDir, 'icon-512.png'), getIconPng(512));
    console.log('✅ Created public/icon-192.png and public/icon-512.png');
}

module.exports = { getIconPng };