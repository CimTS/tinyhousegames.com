const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function hexToRgb(hex) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) {
    throw new TypeError('hex must be a string like #rrggbb');
  }
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

export function renderGridToPixels(grid, registry, buffer) {
  const width = grid.width;
  const height = grid.height;
  const expected = width * height * 4;
  if (!buffer || buffer.length < expected) {
    throw new RangeError('buffer length is too small');
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = typeof grid.get === 'function' ? grid.get(x, y) : grid.cells[y * width + x];
      const meta = typeof grid.getMeta === 'function' ? grid.getMeta(x, y) : grid.meta[y * width + x];
      const element = registry.byId(id);
      const [r, g, b] = element ? hexToRgb(element.color) : hexToRgb('#0b1018');
      const damp = element && element.name === 'soil' && meta === 1;
      const offset = (y * width + x) * 4;
      buffer[offset] = damp ? Math.min(255, r + 16) : r;
      buffer[offset + 1] = damp ? Math.min(255, g + 16) : g;
      buffer[offset + 2] = damp ? Math.min(255, b + 16) : b;
      buffer[offset + 3] = 255;
    }
  }
}
