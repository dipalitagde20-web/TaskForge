import {describe,it,expect} from 'vitest';
import {demo} from '../src/demo';
import {isSnapshot} from '../src/api';
describe('demo and API states',()=>{it('has five agents and seven workflow stages',()=>{expect(demo.agents).toHaveLength(5);expect(demo.steps).toHaveLength(7)});it('keeps run controls disabled',()=>{expect(demo.capabilities.start).toBe(false);expect(demo.capabilities.resume).toBe(false)});it('rejects invalid live data',()=>{expect(isSnapshot({})).toBe(false);expect(isSnapshot(null)).toBe(false)});it('contains deterministic interruption evidence',()=>{expect(demo.recovery.events.some(x=>x.includes('disconnected'))).toBe(true)})});
