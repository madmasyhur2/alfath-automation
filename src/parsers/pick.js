// Mem-parse balasan angka guru saat memilih dari daftar bernomor (kelas, mapel,
// komponen). Tanpa tombol, ini satu-satunya cara guru memilih opsi lewat WhatsApp.

function parsePick(text, options) {
  if (!options || options.length === 0) {
    return { error: 'Tidak ada pilihan tersedia.' };
  }
  const trimmed = String(text == null ? '' : text).trim();
  const num = Number(trimmed);
  if (trimmed === '' || !Number.isInteger(num)) {
    return { error: `Balas dengan angka (1-${options.length}).` };
  }
  if (num < 1 || num > options.length) {
    return { error: `Angka di luar rentang (1-${options.length}).` };
  }
  return { value: options[num - 1] };
}

module.exports = { parsePick };
