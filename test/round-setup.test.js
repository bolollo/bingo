import { describe, it, expect, beforeEach } from 'vitest';
import { setPattern, setPrize, canChangePattern, setStageCount, defaultStages } from '../src/round-setup.js';
import { PRIZES, PRIZE_CATEGORIES, getPrize, isTitle } from '../public/js/shared/prizes.js';
import { ERR } from '../public/js/shared/protocol.js';
import { es } from '../public/js/i18n/es.js';
import { PATTERNS, CATEGORIES } from '../public/js/shared/patterns.js';

let room;
beforeEach(() => {
  room = { status: 'lobby', stages: defaultStages() };
});

describe('setPattern', () => {
  it('del catálogo y personalizada', () => {
    expect(setPattern(room, { id: 'tree' })).toEqual({ ok: true });
    expect(room.stages[0].pattern).toEqual({ id: 'tree' });
    expect(setPattern(room, { id: 'custom', cells: [4, 0] })).toEqual({ ok: true });
    expect(room.stages[0].pattern).toEqual({ id: 'custom', cells: [0, 4] });
  });

  it('jugada rápida: las figuras de una letra la traen activada salvo fast: false', () => {
    expect(setPattern(room, { id: 'col-g' }).ok).toBe(true);
    expect(room.stages[0].pattern).toEqual({ id: 'col-g', fast: true });
    expect(setPattern(room, { id: 'col-g', fast: false }).ok).toBe(true);
    expect(room.stages[0].pattern).toEqual({ id: 'col-g', fast: false });
    expect(setPattern(room, { id: 'tree', fast: true })).toEqual({ ok: false, code: ERR.BAD_PATTERN });
    expect(setPattern(room, { id: 'any-col', fast: true })).toEqual({ ok: false, code: ERR.BAD_PATTERN });
    expect(room.stages[0].pattern).toEqual({ id: 'col-g', fast: false });
  });

  it('rechaza figuras desconocidas o personalizadas inválidas sin tocar la actual', () => {
    expect(setPattern(room, { id: 'pirata' })).toEqual({ ok: false, code: ERR.BAD_PATTERN });
    expect(setPattern(room, { id: 'custom', cells: [12] })).toEqual({ ok: false, code: ERR.BAD_PATTERN });
    expect(room.stages[0].pattern).toEqual({ id: 'any-line' });
  });

  it('solo entre rondas', () => {
    expect(canChangePattern('lobby')).toBe(true);
    expect(canChangePattern('round_over')).toBe(true);
    for (const status of ['playing', 'paused']) {
      room.status = status;
      expect(setPattern(room, { id: 'tree' })).toEqual({ ok: false, code: ERR.ROUND_RUNNING });
    }
  });
});

describe('etapas (premios intermedios)', () => {
  it('añadir etapas propone cartón lleno sin premio; quitar quita las últimas', () => {
    expect(setStageCount(room, 3)).toEqual({ ok: true });
    expect(room.stages.map((s) => s.pattern.id)).toEqual(['any-line', 'full', 'full']);
    expect(room.stages[2].prize).toBeNull();
    setPattern(room, { stage: 1, id: 'x' });
    setPrize(room, { stage: 2, id: 'title-hallaca' }, () => 0);
    expect(room.stages[1].pattern).toEqual({ id: 'x' });
    expect(room.stages[2].prize).toEqual({ kind: 'catalog', id: 'title-hallaca' });
    expect(setStageCount(room, 2).ok).toBe(true);
    expect(room.stages).toHaveLength(2);
  });

  it('límites y etapas inexistentes', () => {
    expect(setStageCount(room, 0)).toEqual({ ok: false, code: ERR.BAD_STAGE });
    expect(setStageCount(room, 4)).toEqual({ ok: false, code: ERR.BAD_STAGE });
    expect(setPattern(room, { stage: 1, id: 'x' })).toEqual({ ok: false, code: ERR.BAD_STAGE });
    expect(setPrize(room, { stage: 2, clear: true }, () => 0)).toEqual({ ok: false, code: ERR.BAD_STAGE });
    room.status = 'playing';
    expect(setStageCount(room, 2)).toEqual({ ok: false, code: ERR.ROUND_RUNNING });
  });

  it('con varias etapas no hay jugada rápida', () => {
    setPattern(room, { id: 'col-g' });
    expect(room.stages[0].pattern.fast).toBe(true);
    setStageCount(room, 2);
    expect(room.stages[0].pattern).toEqual({ id: 'col-g', fast: false });
    expect(setPattern(room, { id: 'col-g', fast: true })).toEqual({ ok: false, code: ERR.BAD_PATTERN });
    expect(setPattern(room, { id: 'col-b' }).ok).toBe(true);
    expect(room.stages[0].pattern).toEqual({ id: 'col-b', fast: false });
  });
});

describe('setPrize', () => {
  it('del catálogo, propio, sorpresa y quitar', () => {
    expect(setPrize(room, { id: 'feast-hallaca' }, () => 0)).toEqual({ ok: true });
    expect(room.stages[0].prize).toEqual({ kind: 'catalog', id: 'feast-hallaca' });
    expect(setPrize(room, { text: '  Un  beso de la abuela ' }, () => 0).ok).toBe(true);
    expect(room.stages[0].prize).toEqual({ kind: 'custom', text: 'Un beso de la abuela' });
    expect(setPrize(room, { surprise: true }, () => 3).ok).toBe(true);
    expect(room.stages[0].prize).toEqual({ kind: 'catalog', id: PRIZES[3].id });
    expect(setPrize(room, { clear: true }, () => 0).ok).toBe(true);
    expect(room.stages[0].prize).toBeNull();
  });

  it('se puede cambiar con la ronda en marcha', () => {
    room.status = 'playing';
    expect(setPrize(room, { id: 'feast-pernil' }, () => 0).ok).toBe(true);
  });

  it('rechaza premios desconocidos y textos inválidos', () => {
    expect(setPrize(room, { id: 'un-carro' }, () => 0)).toEqual({ ok: false, code: ERR.BAD_PRIZE });
    for (const text of ['', '   ', '<b>x</b>', 'a'.repeat(81), 'x\u202Ey']) {
      expect(setPrize(room, { text }, () => 0), JSON.stringify(text)).toEqual({ ok: false, code: ERR.PRIZE_TEXT_INVALID });
    }
    expect(setPrize(room, { text: '🎁'.repeat(80) }, () => 0).ok).toBe(true);
  });
});

describe('catálogo de premios', () => {
  it('ids únicos, categorías conocidas y todos con texto en es.js', () => {
    expect(new Set(PRIZES.map((p) => p.id)).size).toBe(PRIZES.length);
    for (const p of PRIZES) {
      expect(PRIZE_CATEGORIES, p.id).toContain(p.category);
      expect(typeof es.prizes.items[p.id], p.id).toBe('string');
    }
    for (const c of PRIZE_CATEGORIES) expect(typeof es.prizes.categories[c], c).toBe('string');
  });

  it('los títulos se reconocen (para el Salón de la Fama)', () => {
    expect(isTitle({ kind: 'catalog', id: 'title-hallaca' })).toBe(true);
    expect(isTitle({ kind: 'catalog', id: 'feast-hallaca' })).toBe(false);
    expect(isTitle({ kind: 'custom', text: 'Rey' })).toBe(false);
    expect(isTitle(null)).toBe(false);
    expect(getPrize('coupon-call').emoji).toBe('📞');
  });

  it('todas las figuras y categorías de figuras tienen nombre en es.js', () => {
    for (const p of PATTERNS) expect(typeof es.patterns.names[p.id], p.id).toBe('string');
    for (const c of CATEGORIES) expect(typeof es.patterns.categories[c], c).toBe('string');
    expect(typeof es.patterns.names.custom).toBe('string');
  });
});
