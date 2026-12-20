// Keep the service panels, cylindrical wraps and northlights in a single
// sRGB atlas. Bare metal samples the white corner, so a painted part can
// still be merged with its unpainted brackets and hinges.
import * as T from 'three';
import { detailify } from './pbr.js';

const width = 1024, height = 512, gutter = 5;
const panels = {
  gate: [0,0,384,256], glass: [384,0,256,64], coupling: [384,64,256,64],
  roof: [384,128,256,128],
  door: [640,0,128,256], cell: [768,0,128,256], heat: [896,0,128,256],
  chimney: [0,256,512,256], tank: [512,256,256,128], ribs: [512,384,256,128],
  leg: [768,256,128,256], panel: [896,256,128,128], collar: [896,384,64,64],
  pivot: [896,448,64,64],
  burner: [960,384,64,128], filter: [512,384,256,96],
};
const slate = '#283339', iron = '#667375', ivory = '#ede5d3', clay = '#c5572d';
const gold = '#df9435', seal = '#111e25', nickel = '#9aa4a1';

function paint() {
  // Node builds the same hulls for contact and placement without a canvas.
  if (typeof CanvasRenderingContext2D === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  function rect(color, ...bounds) { g.fillStyle = color; g.fillRect(...bounds); }
  function path(color, ...xy) {
    g.beginPath();
    for (let i = 0; i < xy.length; i += 2) g.lineTo(xy[i],xy[i+1]);
    g.fillStyle = color;
    g.fill();
  }
  function fade(h, ...colors) {
    const fill = g.createLinearGradient(0,0,0,h);
    colors.forEach((c,i) => fill.addColorStop(i/(colors.length-1),c));
    return fill;
  }
  function tile(name, base, draw) {
    const [x,y,w,h] = panels[name];
    g.save();
    g.translate(x,y);
    g.beginPath();
    g.rect(0,0,w,h);
    g.clip();
    rect(base,0,0,w,h);
    draw();
    g.restore();
  }
  function grille(x,y,w,h,step) {
    rect('#f7edd48c',x,y,w,h+2);
    rect(seal,x,y,w,h);
    for (let i = y+2; i < y+h-2; i += step) {
      rect(iron,x+2,i,w-4,step*.5);
      rect(nickel,x+2,i,w-4,1);
    }
  }
  function bolts(xs,ys) {
    for (const x of xs) for (const y of ys) {
      rect(slate,x-2,y-2,5,5);
      rect(nickel,x-1,y-1,3,2);
    }
  }
  rect('#ffffff',0,0,width,height);

  tile('gate',fade(256,'#38454b','#899394','#526268'),() => {
    // Up arrows sit on the roll-up door, beneath the travelling arm.
    for (const x of [16,348]) {
      rect(slate,x,0,20,256);
      for (let y=0; y<256; y+=32) path(gold,x,y,x+20,y-9,x+20,y+7,x,y+16);
    }
    for (const x of [65,249]) {
      path(seal,x,36,x+70,36,x+70,66,x,66);
      rect('#233b4b',x+3,39,64,22);
      rect('#92b2b8',x+6,39,57,4);
    }
    for (const y of [107,142]) path(ivory,145,y,192,y-23,239,y,239,y+18,192,y-5,145,y+18);
    for (let y=19; y<255; y+=37.3) {
      rect('#2831378a',36,y,312,4);
      rect('#f9ecce68',36,y+5,312,2);
    }
  });
  tile('glass',fade(64,'#101a28','#34536b','#658ea3','#263c51','#112331'),() => {
    g.scale(1,.5);
    for (let x=-48; x<256; x+=86) {
      path('#c5eafa3b',x+30,0,x+54,0,x+20,128,x-4,128);
      rect('#e5cca5',x+55,14,46,4);
    }
    for (const y of [0,119]) rect(slate,0,y,256,9);
  });
  tile('coupling',ivory,() => {
    for (let x=5; x<250; x+=30.75) {
      rect(iron,x,0,3,64);
      rect(slate,x-1,0,5,11);
      rect(slate,x-1,55,5,9);
    }
    for (const x of [17,140]) rect(clay,x,0,14,64);
    rect(slate,0,32,256,12);
  });
  tile('roof','#d2cdbf',() => {
    for (let x=20; x<256; x+=54) {
      rect('#8b8c85',x,0,4,128);
      rect(ivory,x+2,0,3,128);
      bolts([x+1],[14,113]);
    }
    rect(clay,0,96,256,9);
    rect(ivory,0,106,256,3);
  });

  for (const name of ['door','cell','heat','leg']) {
    tile(name,fade(256,'#b0aa9d',ivory,'#d0cabb','#ab9d8a'),() => {
      for (const x of [12,112]) rect('#7f827d',x,10,4,236);
      bolts([21,106],[18,235]);
      rect('#827d72',12,172,103,2);
      if (name==='leg') {
        rect(slate,24,47,80,106);
        rect(iron,32,51,64,98);
        rect(seal,37,54,54,91);
        for (const x of [44,60,76]) rect('#63a5a5',x,62,8,64);
        for (const y of [185,203]) path(clay,0,y,128,y-14,128,y-4,0,y+10);
      } else if (name==='heat') {
        rect(clay,16,12,96,105);
        path(ivory,64,26,100,95,28,95);
        path(clay,64,43,87,87,41,87);
        for (const x of [55,63,71]) path(ivory,x,80,x+3,67,x+5,64,x+5,75,x+2,81);
        grille(24,189,80,37,7);
        rect(slate,30,132,68,19);
        rect(nickel,36,137,37,5);
      } else {
        if (name==='cell') {
          rect(slate,14,30,100,92);
          path(gold,65,39,85,39,68,68,85,68,43,113,55,80,41,80);
        } else {
          rect(clay,0,117,128,21);
          for (const x of [22,31,40]) rect(ivory,x,117,5,21);
        }
        grille(25,191,78,32,8);
        rect(slate,68,146,33,15);
        rect(nickel,74,150,21,4);
      }
    });
  }

  tile('chimney',fade(256,'#706860','#faf2de','#d5cdbc','#f6efda','#998b79'),() => {
    // Lathe UV rows follow the flared mouth down to the intake skirt.
    for (let x=5; x<506; x+=62.75) {
      rect('#867f72',x,0,1.5,256);
      rect('#fff1d2',x+2,0,1.5,256);
      for (const y of [83,129,189]) {
        rect(iron,x-2,y,6,10);
        rect(nickel,x-1,y+1,4,6);
      }
    }
    for (const y of [91,135,174,201]) {
      rect('#756e656e',0,y,512,2);
      rect('#f9eedb',0,y+2,512,1);
    }
    for (const x of [28,279]) {
      rect(clay,x,140,76,30);
      for (const dx of [9,19,29]) path(ivory,x+dx,166,x+dx+9,144,x+dx+14,144,x+dx+5,166);
      grille(x+47,146,23,18,6);
    }
  });
  tile('tank',fade(128,'#978d81',ivory,'#eee1cd','#998c75'),() => {
    for (const x of [16,141]) {
      rect('#806a59',x,0,1.5,128);
      rect(slate,x+12,44,13,57);
      rect('#6f9e9e',x+15,56,7,42);
      for (let y=48; y<96; y+=6) rect(iron,x+25,y,y%12?4:8,1.5);
      rect(clay,x+38,50,26,17);
      for (const u of [42,49,56]) rect(ivory,x+u,54,3,9);
    }
    rect(iron,0,105,256,2);
  });
  tile('ribs',slate,() => {
    for (let x=5; x<251; x+=10.25) {
      rect(iron,x,0,5,128);
      rect(nickel,x,0,2,128);
    }
    for (const y of [14,105]) rect(seal,0,y,256,9);
    rect(clay,0,87,256,12);
  });
  tile('panel',slate,() => {
    rect(iron,10,10,108,108);
    rect(seal,14,14,100,100);
    rect('#486a70',22,24,84,39);
    for (const x of [29,42,55,68]) rect('#a1e1d1',x,32,8,21);
    for (const x of [24,46,68,90]) rect(x===90?clay:nickel,x,81,15,15);
  });
  tile('collar',ivory,() => {
    g.scale(.5,2/3);
    for (let x=5; x<123; x+=29.5) {
      rect(iron,x,0,2,96);
      rect(nickel,x+2,0,2,96);
    }
    rect(clay,14,0,12,96);
    rect(clay,73,0,12,96);
    for (const y of [15,70]) rect(slate,0,y,128,6);
  });
  tile('pivot',slate,() => {
    for (const [radius,tint] of [[22,seal],[18,nickel],[15,'#c3c3b5'],[7,iron]]) {
      g.beginPath();
      g.arc(32,32,radius,0,Math.PI*2);
      g.fillStyle = tint;
      g.fill();
    }
    rect(slate,27,30,10,4);
  });
  tile('burner','#1b2022',() => {
    for (let y=18; y<121; y+=25.8) {
      rect('#442220',9,y-5,46,17);
      rect('#783420',10,y-2,44,12);
      rect(iron,10,y+13,44,3);
    }
    bolts([10,53],[10,117]);
  });
  // Untextured triangles use a constant UV of (0, 0) in this gutter.
  rect('#ffffff',0,height-4,4,4);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

let finish;
export function foundryPaint() {
  return finish ??= detailify(new T.MeshStandardMaterial({
    map: paint(), vertexColors: true, roughness: .55, metalness: .16,
  }), .68);
}

// Three's box groups are +X, -X, +Y, -Y, +Z, -Z. Cylinders have a
// sidewall followed by the two caps. A lathe or torus is one continuous wrap.
const boxFaces = ['right','left','top','bottom','front','back'];
export function coat(g,tint) {
  const uv = g.attributes.uv;
  const color = new T.Color(tint.base ?? tint);
  const rgb = new Float32Array(uv.count*3);
  for (let i=0; i<uv.count; i++) color.toArray(rgb,i*3);
  g.setAttribute('color',new T.BufferAttribute(rgb,3));
  if (typeof tint === 'number' || !foundryPaint().map) {
    uv.array.fill(0);
    return;
  }
  const out = new T.BufferAttribute(new Float32Array(uv.count*2),2);
  const groups = g.groups.length ? g.groups : [{start:0,count:g.index?.count ?? uv.count}];
  const keys = g.type === 'CylinderGeometry' ? ['wall','top','bottom'] : boxFaces;
  for (const {start,count,materialIndex} of groups) {
    const name = tint[keys[materialIndex] ?? 'wall'];
    if (!name) continue;
    const [x,y,w,h] = panels[name];
    for (let i=start; i<start+count; i++) {
      const j = g.index ? g.index.getX(i) : i;
      const u = gutter + uv.getX(j)*(w-2*gutter);
      const v = gutter + (1-uv.getY(j))*(h-2*gutter);
      out.setXY(j,(x+u)/width,1-(y+v)/height);
      rgb.fill(1,j*3,j*3+3);
    }
  }
  g.setAttribute('uv',out);
}
