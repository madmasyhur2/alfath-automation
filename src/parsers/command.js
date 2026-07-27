// src/parsers/command.js
// Mem-parse baris perintah teks. Garis miring opsional — "/absen 7A" dan
// "absen 7A" sama-sama valid (mengetik "/" di keyboard ponsel menambah friksi
// tanpa manfaat, lihat spec §5).

function parseCommand(text) {
  const trimmed = String(text == null ? '' : text).trim();
  if (trimmed === '') return { cmd: '', args: '' };

  const withoutSlash = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  const spaceIdx = withoutSlash.search(/\s/);

  if (spaceIdx === -1) {
    return { cmd: withoutSlash.toLowerCase(), args: '' };
  }
  return {
    cmd: withoutSlash.slice(0, spaceIdx).toLowerCase(),
    args: withoutSlash.slice(spaceIdx).trim().replace(/\s+/g, ' '),
  };
}

module.exports = { parseCommand };
