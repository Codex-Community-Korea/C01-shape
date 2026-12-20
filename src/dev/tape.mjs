const HZ = 60;
const LIMIT = HZ * 60;
const defaults = {
  keys: [], hits: [], dx: 0, dy: 0, left: false, right: false,
  leftDown: false, rightDown: false, wheel: 0, locked: true, stick: null, pointer: null,
  touchMode: false, touchKeys: [], touchHits: [],
  taps: [], free: false, cx: 0.5, cy: 0.5,
};
const fields = Object.keys(defaults);
const code = /^[A-Z][A-Za-z0-9]{0,31}$/;

function check(condition, message) {
  if (!condition) throw new TypeError(message);
}

// Read data properties only. Reject unknown fields instead of merging imported
// objects into the game's controls or allowing a getter to execute on replay.
function record(value, allowed) {
  check(value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), '잘못된 입력 객체입니다.');
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    check(allowed.includes(key) && d.enumerable && Object.hasOwn(d, 'value'), '허용되지 않은 입력 필드입니다.');
  }
}

function list(value, limit) {
  check(Array.isArray(value) && value.length <= limit, '입력 배열의 형식이나 길이가 잘못되었습니다.');
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, i);
    check(d && Object.hasOwn(d, 'value'), '입력 배열에 비어 있거나 잘못된 항목이 있습니다.');
  }
}

function keys(value) {
  list(value, 32);
  const result = [];
  for (let i = 0; i < value.length; i++) {
    const key = value[i];
    check(typeof key === 'string' && key.length <= 32 && code.test(key), '잘못된 물리 키 코드입니다.');
    result.push(key);
  }
  return result;
}

function number(value, limit, min = -limit) {
  check(Number.isFinite(value) && value >= min && value <= limit, '입력 수치가 허용 범위를 벗어났습니다.');
  return value === 0 ? 0 : value; // JSON does not distinguish -0 from 0.
}

// Input.tapFraction uses elapsed seconds, never the original event timestamp.
function taps(value) {
  list(value, 4);
  const result = [];
  for (let i = 0; i < value.length; i++) {
    const pair = value[i];
    list(pair, 2);
    check(pair.length === 2 && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(pair[0]) &&
      !result.some(([key]) => key === pair[0]), '짧은 이동 입력의 키가 잘못되었거나 중복되었습니다.');
    result.push([pair[0], number(pair[1], LIMIT / HZ, 0)]);
  }
  return result;
}

function normalize(frame) {
  record(frame, fields);
  const f = { ...defaults, ...frame };
  f.keys = keys(f.keys);
  f.hits = keys(f.hits);
  f.touchKeys = keys(f.touchKeys);
  f.touchHits = keys(f.touchHits);
  f.taps = taps(f.taps);
  f.cx = number(f.cx, 1, 0);
  f.cy = number(f.cy, 1, 0);
  // Pointer movement and wheel ticks accumulate between simulation frames.
  f.dx = number(f.dx, 65536);
  f.dy = number(f.dy, 65536);
  f.wheel = number(f.wheel, 4096);
  for (const key of ['left', 'right', 'leftDown', 'rightDown', 'locked', 'free', 'touchMode'])
    check(typeof f[key] === 'boolean', '버튼과 포인터 상태는 참 또는 거짓이어야 합니다.');
  if (f.pointer !== null) {
    list(f.pointer, 2);
    check(f.pointer.length === 2, '조준 위치에는 두 좌표가 필요합니다.');
    f.pointer = [number(f.pointer[0], 1), number(f.pointer[1], 1)];
  }
  if (f.stick !== null) {
    list(f.stick, 2);
    check(f.stick.length === 2, '조이스틱에는 두 축이 필요합니다.');
    f.stick = [number(f.stick[0], 1), number(f.stick[1], 1)];
  }
  return f;
}

function copy(f) {
  return { ...f, keys: [...f.keys], hits: [...f.hits], touchKeys: [...f.touchKeys], touchHits: [...f.touchHits],
    taps: f.taps.map(pair => [...pair]),
    stick: f.stick && [...f.stick], pointer: f.pointer && [...f.pointer] };
}

export class Tape {
  #slots = [];
  #next = 0;

  push(frame) {
    this.#slots[this.#next] = normalize(frame);
    this.#next = (this.#next + 1) % LIMIT;
  }

  clear() {
    this.#slots.length = 0;
    this.#next = 0;
  }

  get size() { return this.#slots.length; }

  get frames() {
    const first = this.size === LIMIT ? this.#next : 0;
    return this.#slots.map((_, i) => copy(this.#slots[(first + i) % LIMIT]));
  }
}

// Each step is [repeat count, frame]. Missing values reset to their defaults
// every frame, so a press or mouse delta never leaks into the next step.
export function encodePlan(frames) {
  list(frames, LIMIT);
  const steps = [];
  let previous;
  for (let i = 0; i < frames.length; i++) {
    const frame = normalize(frames[i]);
    const packed = {};
    for (const key of fields) {
      const v = frame[key];
      if (Array.isArray(defaults[key]) ? v.length > 0 : v !== defaults[key]) packed[key] = v;
    }
    const signature = JSON.stringify(packed);
    if (signature === previous) steps.at(-1)[0]++;
    else steps.push([1, packed]);
    previous = signature;
  }
  return { version: 1, hz: HZ, steps };
}

export function decodePlan(plan) {
  record(plan, ['version', 'hz', 'steps']);
  check(plan.version === 1 && plan.hz === HZ, '입력 기록의 형식 또는 재생 주파수가 맞지 않습니다.');
  list(plan.steps, LIMIT);
  const frames = [];
  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i];
    list(step, 2);
    const count = step[0];
    check(step.length === 2 && Number.isSafeInteger(count) && count > 0 && count <= LIMIT - frames.length,
      '반복 횟수가 잘못되었거나 입력 기록이 60초를 초과했습니다.');
    const frame = normalize(step[1]);
    for (let j = 0; j < count; j++) frames.push(copy(frame));
  }
  return frames;
}
