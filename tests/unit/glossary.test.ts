import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY, GLOSSARY_MAP, searchGlossary, normalizeText } from '../../src/pedagogy/glossary';
import { TOOL_HELP } from '../../src/pedagogy/help';

test('glossaire : identifiants uniques, renvois et fiches d’outils valides', () => {
  assert.equal(new Set(GLOSSARY.map((e) => e.id)).size, GLOSSARY.length);
  for (const e of GLOSSARY) {
    assert.ok(e.term && e.definition.length > 20, e.id);
    for (const s of e.see ?? []) assert.ok(GLOSSARY_MAP[s], `${e.id} → ${s} introuvable`);
    if (e.tool) assert.ok(TOOL_HELP[e.tool], `${e.id} → fiche ${e.tool} introuvable`);
  }
});

test('glossaire : recherche insensible aux accents et à la casse, terme prioritaire', () => {
  assert.equal(normalizeText('  Échelle  D’impression '), 'echelle d impression');
  assert.equal(searchGlossary('echelle')[0].id, 'echelle');
  assert.equal(searchGlossary('STL')[0].id, 'stl');
  assert.ok(searchGlossary('neptune').some((e) => e.id === 'volume-impression'), 'recherche dans les définitions');
  assert.equal(searchGlossary('mot introuvable xyz').length, 0);
  assert.ok(searchGlossary('', 'impression').every((e) => e.category === 'impression'));
  assert.equal(searchGlossary('').length, GLOSSARY.length);
});
