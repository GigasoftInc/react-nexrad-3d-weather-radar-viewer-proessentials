/** Unpacks bzip2, the packing inside of NEXRAD files. One block holds up to 900,000 bytes. */
const FAST = 10;
const next = new Uint32Array(900_000);
const selectors = new Uint8Array(18_002);

export function bunzip(input: Uint8Array): Uint8Array<ArrayBuffer> {
  let at = 0, held = 0, bits = 0;
  let output = new Uint8Array(input.length * 8), size = 0;

  function read(count: number) {
    while (bits < count) {
      held = held << 8 | input[at++];
      bits += 8;
    }
    bits -= count;
    return held >>> bits & (1 << count) - 1;
  }

  if (read(8) !== 0x42 || read(8) !== 0x5a || read(8) !== 0x68) throw new Error('This part of the file is not packed with bzip2.');
  const largest = (read(8) - 0x30) * 100_000;

  while (read(24) === 0x314159) {
    read(24);
    read(16);
    read(16);
    read(1);
    const origin = read(24);

    // The bytes that occur.
    const symbols: number[] = [], ranges = read(16);
    for (let high = 0; high < 16; high++) {
      if (!(ranges >> 15 - high & 1)) continue;
      const used = read(16);
      for (let low = 0; low < 16; low++) if (used >> 15 - low & 1) symbols.push(high * 16 + low);
    }

    // Which table decodes which 50 codes.
    const tableCount = read(3), selectorCount = read(15), order = [0, 1, 2, 3, 4, 5];
    for (let i = 0; i < selectorCount; i++) {
      let place = 0;
      while (read(1)) place++;
      const [table] = order.splice(place, 1);
      order.unshift(table);
      selectors[i] = table;
    }
    const end = symbols.length + 1;
    const tables = Array.from({ length: tableCount }, () => {
      const lengths = new Uint8Array(end + 1);
      let length = read(5);
      for (let i = 0; i <= end; i++) {
        while (read(1)) length += read(1) ? -1 : 1;
        lengths[i] = length;
      }
      return createTable(lengths);
    });

    // Codes to bytes: runs, and places in a list where the last used byte comes first.
    const counts = new Uint32Array(256), list = Uint8Array.from(symbols);
    let filled = 0, run = 0, weight = 1, group = 0, left = 0, table = tables[0];
    for (;;) {
      if (left === 0) {
        table = tables[selectors[group++]];
        left = 50;
      }
      left--;
      while (bits <= 20) {
        held = held << 8 | input[at++];
        bits += 8;
      }
      let symbol: number;
      const fast = table.fast[held >>> bits - FAST & (1 << FAST) - 1];
      if (fast) {
        bits -= fast & 31;
        symbol = fast >> 5;
      } else {
        let length = FAST + 1;
        while ((held >>> bits - length & (1 << length) - 1) > table.limits[length]) length++;
        symbol = table.symbols[(held >>> bits - length & (1 << length) - 1) - table.bases[length]];
        bits -= length;
      }
      if (symbol < 2) {
        run += weight << symbol;
        weight <<= 1;
        continue;
      }
      if (run) {
        const byte = list[0];
        counts[byte] += run;
        next.fill(byte, filled, filled += run);
        run = 0;
        weight = 1;
      }
      if (symbol === end) break;
      const place = symbol - 1, byte = list[place];
      list.copyWithin(1, 0, place);
      list[0] = byte;
      counts[byte]++;
      next[filled++] = byte;
      if (filled > largest) throw new Error('This part of the file is damaged.');
    }

    // Backwards through the sorted text, then the runs of four and more equal bytes.
    for (let byte = 0, sum = 0; byte < 256; byte++) {
      const count = counts[byte];
      counts[byte] = sum;
      sum += count;
    }
    for (let i = 0; i < filled; i++) next[counts[next[i] & 0xff]++] |= i << 8;
    let place = next[origin] >>> 8, last = -1, same = 0;
    for (let i = 0; i < filled; i++) {
      const value = next[place], byte = value & 0xff;
      place = value >>> 8;
      if (size + 256 > output.length) {
        const larger = new Uint8Array(output.length * 2 + 256);
        larger.set(output);
        output = larger;
      }
      if (same === 4) {
        output.fill(last, size, size += byte);
        same = 0;
        last = -1;
        continue;
      }
      same = byte === last ? same + 1 : 1;
      last = byte;
      output[size++] = byte;
    }
  }
  return output.slice(0, size);
}

/** Codes up to FAST bits are found with one look, longer ones with their limits. */
function createTable(lengths: Uint8Array) {
  const fast = new Uint16Array(1 << FAST), limits = new Int32Array(22).fill(-1), bases = new Int32Array(22), symbols: number[] = [];
  let code = 0;
  for (let length = 1; length <= 20; length++) {
    bases[length] = code - symbols.length;
    for (let symbol = 0; symbol < lengths.length; symbol++) {
      if (lengths[symbol] !== length) continue;
      if (length <= FAST) fast.fill(symbol << 5 | length, code << FAST - length, code + 1 << FAST - length);
      symbols.push(symbol);
      code++;
    }
    limits[length] = code - 1;
    code <<= 1;
  }
  limits[21] = 0x7fffffff;
  return { fast, limits, bases, symbols };
}
