/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { parseProject, projectOf } from './io/file';
import { allowedCables, allowedSpeeds, mediaProblem } from './model/media';
import { sampleDiagram } from './sample';
import { emptyDiagram, useStore } from './store';

describe('ports decide the cable', () => {
  const setup = () => {
    useStore.getState().setDiagram(emptyDiagram());
    const a = useStore.getState().addDevice('switch', 0, 0), b = useStore.getState().addDevice('l3', 0, 200);
    const id = useStore.getState().addLink(a, b)!;
    const link = () => useStore.getState().diagram.links[0];
    const devs = () => new Map(useStore.getState().diagram.devices.map((d) => [d.id, d]));
    return { id, link, devs };
  };
  it('allows copper only on RJ45, at 1G', () => {
    const { link, devs } = setup();
    expect(allowedCables(link(), devs())).toEqual(['copper']);
    expect(allowedSpeeds(link(), devs())).toEqual(['1g']);
  });
  it('opens fiber and 10G on SFP+ ports, and falls back when moved to copper', () => {
    const { id, link, devs } = setup();
    useStore.getState().updateLink(id, { aPort: 'Te1/1/1' });
    useStore.getState().updateLink(id, { bPort: 'Te1/1/1' });
    expect(allowedCables(link(), devs())).toContain('sm');
    useStore.getState().updateLink(id, { cable: 'sm', speed: '10g' });
    expect(mediaProblem(link(), devs())).toEqual({});
    useStore.getState().updateLink(id, { bPort: 'Gi1/0/2' });
    expect(link()).toMatchObject({ cable: 'copper', speed: '1g' });
  });
});

const SAMPLES = import.meta.glob<string>('../samples/*.pby', { query: '?raw', import: 'default', eager: true });

describe('shipped samples', () => {
  it('follow the port rules', () => {
    const bad: string[] = [];
    const files: [string, ReturnType<typeof parseProject>][] = [['first run', projectOf(sampleDiagram())], ...Object.entries(SAMPLES).map(([f, text]): [string, ReturnType<typeof parseProject>] => [f, parseProject(text)])];
    expect(files.length).toBeGreaterThan(5);
    for (const [name, p] of files) for (const page of p.pages) {
      const devs = new Map(page.devices.map((d) => [d.id, d]));
      for (const l of page.links) {
        const m = mediaProblem(l, devs);
        if (m.cable || m.speed) bad.push(`${name} ${devs.get(l.a)!.hostname} ${l.aPort} ${devs.get(l.b)!.hostname} ${l.bPort} ${l.cable} ${l.speed}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
