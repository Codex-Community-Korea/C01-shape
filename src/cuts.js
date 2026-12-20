// Local review builds can isolate a single change without altering a save.
const selection=new URLSearchParams(globalThis.location?.search).get('cuts')
const chosen=selection===null||selection==='all'?null:new Set(selection.split(',').map(Number))
export const cut = n => chosen===null||chosen.has(n)
