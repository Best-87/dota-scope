import test from 'node:test'; import assert from 'node:assert/strict';
import { splitItemLinks } from '../src/components/common/ItemLinkedText.tsx';
test('item names link preserving text',()=>{const p=splitItemLinks('Compra Spirit Vessel, Eye of Skadi o Silver Edge.');assert.equal(p.map(x=>x.text).join(''),'Compra Spirit Vessel, Eye of Skadi o Silver Edge.');assert.deepEqual(p.filter(x=>x.item).map(x=>x.item),['Spirit Vessel','Eye of Skadi','Silver Edge'])});
