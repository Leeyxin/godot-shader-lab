// Only used for UI routing, never for rewriting or transpiling shader code.
export function stripComments(source) { return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' '); }
export function shaderMode(source) { return stripComments(source).match(/\bshader_type\s+(\w+)\s*;/)?.[1] || null; }
export function colorHex(values) { return '#' + values.slice(0, 3).map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join(''); }
export function hexColor(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); }
export function errorSummary(lines) { const clean = lines.filter(line => !/^\s*(at:|<C\+\+|WARNING:)/.test(line)); return (clean.length ? clean : lines).join('\n').slice(-12000); }
