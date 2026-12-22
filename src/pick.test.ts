import { describe, expect, it } from 'vitest';
import { pickCable } from './geometry/pick';
import { route } from './geometry/route';

// A switch over a column of three devices: all three cables run down the same line.
const sw = { x: 0, y: 0 };
const links = [130, 260, 390].map((y, i) => ({ id: `n${i + 1}`, pts: route(sw, { x: 0, y }, 'orth').pts }));

describe('clicking a shared cable', () => {
  it('picks the device just below the click, whichever cable is on top', () => {
    expect(pickCable(links, { x: 0, y: 60 }, 'n3')).toBe('n1');
    expect(pickCable(links, { x: 0, y: 200 }, 'n3')).toBe('n2');
    expect(pickCable(links, { x: 0, y: 330 }, 'n3')).toBe('n3');
  });
  it('leaves a lone cable alone', () => {
    expect(pickCable([links[2]], { x: 0, y: 60 }, 'n3')).toBe('n3');
  });
});
