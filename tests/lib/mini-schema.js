// テスト専用: このリポジトリの schema で使う JSON Schema の部分集合だけを検査する小さな実装
'use strict';
function validate(schema, data, root, path) {
  root = root || schema; path = path || '$';
  const errs = [];
  if (schema.$ref) { const p = schema.$ref.replace(/^#\//, '').split('/'); let s = root; for (const k of p) s = s[k]; return validate(s, data, root, path); }
  if (schema.oneOf) {
    const ok = schema.oneOf.filter((s) => validate(s, data, root, path).length === 0).length;
    if (ok !== 1) errs.push(path + ': oneOf に ' + ok + ' 件一致');
    return errs;
  }
  const t = schema.type;
  const typeOk = (tt) => tt === 'object' ? data && typeof data === 'object' && !Array.isArray(data) : tt === 'array' ? Array.isArray(data) : tt === 'integer' ? Number.isInteger(data) : tt === 'number' ? typeof data === 'number' : typeof data === tt;
  if (t && !typeOk(t)) return [path + ': type ' + t];
  if ('const' in schema && data !== schema.const) errs.push(path + ': const');
  if (schema.enum && !schema.enum.includes(data)) errs.push(path + ': enum');
  if (typeof data === 'string') {
    if (schema.minLength !== undefined && data.length < schema.minLength) errs.push(path + ': minLength');
    if (schema.pattern && !new RegExp(schema.pattern).test(data)) errs.push(path + ': pattern');
  }
  if (typeof data === 'number') {
    if (schema.minimum !== undefined && data < schema.minimum) errs.push(path + ': minimum');
    if (schema.maximum !== undefined && data > schema.maximum) errs.push(path + ': maximum');
    if (schema.exclusiveMinimum !== undefined && data <= schema.exclusiveMinimum) errs.push(path + ': exclusiveMinimum');
  }
  if (Array.isArray(data)) {
    if (schema.minItems !== undefined && data.length < schema.minItems) errs.push(path + ': minItems');
    if (schema.maxItems !== undefined && data.length > schema.maxItems) errs.push(path + ': maxItems');
    if (schema.items) data.forEach((x, i) => errs.push(...validate(schema.items, x, root, path + '[' + i + ']')));
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const props = schema.properties || {};
    if (schema.minProperties !== undefined && Object.keys(data).length < schema.minProperties) errs.push(path + ': minProperties');
    (schema.required || []).forEach((k) => { if (!(k in data)) errs.push(path + ': required ' + k); });
    for (const k of Object.keys(data)) {
      if (props[k]) errs.push(...validate(props[k], data[k], root, path + '.' + k));
      else if (schema.additionalProperties === false) errs.push(path + ': 追加のキー ' + k);
    }
  }
  return errs;
}
module.exports = { validate };
