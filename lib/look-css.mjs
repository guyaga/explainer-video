// The stylesheet for each look: one shared base, then the look's own type, texture, items and presenter treatment.
// Colours come in as roles (lib/looks.mjs palette, after the brand is applied), so a brand swap never breaks contrast rules.
const a = (hex, alpha) => { // hex → rgba
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};
const NOISE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;

export function CSS(lid, { pal: p, fonts: f, rtl, W, H, bar }) {
  const start = rtl ? "right" : "left";
  const base = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:${p.bg}}
body{font-family:"${f.body}",sans-serif;font-weight:${f.wBody};color:${p.ink};-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
#root{position:relative;width:${W}px;height:${H}px;overflow:hidden}
#set{position:absolute;inset:-48px;transform-origin:50% 50%}
.scene{position:absolute;inset:0}
.zone{position:absolute;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:30px;direction:${rtl ? "rtl" : "ltr"};text-align:start}
.ttl{font-family:"${f.display}",sans-serif;font-weight:${f.wDisplay};line-height:1.06;text-wrap:balance;letter-spacing:${rtl ? "0" : "-.015em"}}
.w{display:inline-block;overflow:hidden;vertical-align:top;padding:.1em .04em .16em;margin:-.1em -.04em -.16em}
.wi{display:inline-block;will-change:transform}
.hl{position:relative;display:inline-block;z-index:0}
.hlbar{position:absolute;z-index:-1;display:block;transform:scaleX(0);transform-origin:${start} center}
.kick{display:flex;align-items:center;gap:16px;font-size:34px;font-weight:${f.wStrong};letter-spacing:${rtl ? "0" : ".02em"}}
.kl{display:inline-block;width:46px;height:4px;flex:none}
.sub{font-size:44px;line-height:1.35;max-width:1000px}
.pts{list-style:none;display:flex;flex-direction:column;gap:18px;width:100%}
.pts li{position:relative;display:flex;align-items:center;gap:26px;font-size:52px;line-height:1.22}
.mk{position:relative;flex:none;width:64px;height:64px;display:flex;align-items:center;justify-content:center}
.mk svg{position:absolute;inset:0;width:100%;height:100%;fill:none;overflow:visible}
.mk .box,.mk .tick,.mk .node{display:none}
.mk .box,.mk .tick,.sn .ring circle{stroke-dasharray:1;stroke-dashoffset:0}
.num{font-family:"${f.display}",sans-serif;line-height:1}
.lead{display:none}
.stp{position:relative;display:grid;grid-template-columns:repeat(var(--n),1fr);gap:30px;width:100%;margin-top:14px}
.rail{position:absolute;top:56px;left:8%;right:8%;height:4px}
.railfill{position:absolute;inset:0;display:block;transform:scaleX(0);transform-origin:${start} center}
.st{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:22px}
.sn{position:relative;width:112px;height:112px;display:flex;align-items:center;justify-content:center;font-size:50px;z-index:1}
.sn .ring{position:absolute;inset:-6px;width:calc(100% + 12px);height:calc(100% + 12px);fill:none;display:none;transform:rotate(-90deg)}
.st .tx{font-size:46px;line-height:1.22;font-weight:${f.wStrong};text-wrap:balance}
.big{line-height:.95}
.chapno{font-family:"${f.display}",sans-serif;font-size:240px;line-height:.85}
.opts{display:grid;grid-template-columns:1fr 1fr;gap:22px;width:100%}
.opt{display:flex;align-items:center;gap:22px;font-size:40px;padding:24px 30px;border:2px solid currentColor}
.letter{width:58px;height:58px;flex:none;border-radius:50%;border:2px solid currentColor;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:30px}
.logo{max-height:110px;max-width:380px;object-fit:contain}
#wipe{position:absolute;inset:0;transform:translateX(-200%);pointer-events:none}
#pres{position:absolute;left:0;top:0;transform-origin:0 0}
#pclip{position:absolute;inset:0}
#pvid{display:block}
#pdisc,#pring{position:absolute;border-radius:50%;opacity:0}
#pslab{position:absolute;opacity:0}
#plabel{position:absolute;opacity:0;width:240px}
#grain{position:absolute;inset:0;background-image:${NOISE};background-size:240px 240px;pointer-events:none}
#vig{position:absolute;inset:0;pointer-events:none}
.bar{position:absolute;left:0;bottom:0;height:10px;width:${W}px;transform-origin:${start} center;background:${p.accent}}
`;
  return base + (LOOK_CSS[lid] || LOOK_CSS.studio)(p, f, rtl, start);
}

const LOOK_CSS = {
  // Broadcast Set: deep teal set, a warm light pool behind the presenter, soft out-of-focus set flats, lower-third bars.
  studio: (p, f, rtl, start) => `
html,body{background:${p.bg}}
#set{background:linear-gradient(180deg,${p.bg2} 0%,${p.bg} 72%)}
.far{position:absolute;left:-400px;top:0;width:3400px;height:830px;background:repeating-linear-gradient(90deg,${a("#000000", 0.22)} 0 3px,${a(p.ink, 0.035)} 3px 5px,transparent 5px 150px)}
.far i{position:absolute;display:block;top:110px;width:8px;height:560px;border-radius:4px;background:linear-gradient(180deg,${a("#FFF4DC", 0)},${a("#FFF4DC", 0.85)} 30%,${a("#FFF4DC", 0.85)} 70%,${a("#FFF4DC", 0)});box-shadow:0 0 34px 6px ${a(p.accent, 0.22)};opacity:.5}
.far i:nth-child(1){left:455px}.far i:nth-child(2){left:1205px;height:480px;top:150px}.far i:nth-child(3){left:2105px}.far i:nth-child(4){left:2855px;height:500px}
.pool{position:absolute;left:200px;top:-40px;width:1520px;height:1200px;background:radial-gradient(closest-side,${a(p.pool, 0.95)},${a(p.pool, 0.35)} 55%,${a(p.pool, 0)})}
.floor{position:absolute;left:0;right:0;bottom:0;height:250px;background:linear-gradient(180deg,${a("#000000", 0)},${a("#000000", 0.38)});border-top:1px solid ${a(p.ink, 0.07)}}
.ttl{color:${p.ink}}
.hlbar{left:0;right:0;bottom:.04em;height:.09em;background:${p.accent}}
body{--hl-ink:${p.accent}}
.kick{color:${p.accentText}}
.kl{background:${p.accent}}
.sub{color:${p.muted};font-weight:${f.wBody}}
.pts li{background:${p.panel};padding:22px 32px;border-${start}:6px solid ${p.accent};border-radius:6px;font-weight:${f.wBody}}
.pts .mk{width:52px;height:56px;overflow:hidden}
.num{font-size:46px;color:${p.accent}}
.pts.check .num{font-size:40px}
.rail{background:${a(p.ink, 0.18)}}
.railfill{background:${p.accent}}
.sn{border-radius:50%;background:${p.bg};border:3px solid ${a(p.ink, 0.35)};color:${p.ink};font-family:"${f.display}",sans-serif}
.st .tx{color:${p.ink}}
.big{color:${p.ink}}
.chapno{color:${p.accent}}
.opt{border-color:${a(p.ink, 0.3)};border-radius:6px}
#pvid{filter:drop-shadow(0 40px 46px rgba(0,0,0,.42))}
#pdisc{background:radial-gradient(circle at 50% 35%,${p.pool},${p.bg2})}
#pring{border:6px solid ${p.accent};box-shadow:0 20px 50px rgba(0,0,0,.45)}
#grain{opacity:.1;mix-blend-mode:overlay}
#vig{background:radial-gradient(ellipse 75% 70% at 50% 45%,transparent 55%,rgba(0,0,0,.42))}
`,

  // Workbook: graph paper, a red margin on the writing side, blue-ink headlines, highlighter, red pen, the presenter as a sticker.
  workbook: (p, f, rtl, start) => `
html,body{background:${p.bg}}
.paper{position:absolute;inset:0;background-color:${p.bg};background-image:linear-gradient(${a(p.grid, 0.42)} 1.5px,transparent 1.5px),linear-gradient(90deg,${a(p.grid, 0.42)} 1.5px,transparent 1.5px),linear-gradient(${a(p.grid, 0.2)} 1px,transparent 1px),linear-gradient(90deg,${a(p.grid, 0.2)} 1px,transparent 1px);background-size:180px 180px,180px 180px,36px 36px,36px 36px;background-position:-1px -1px}
.margin{position:absolute;top:0;bottom:0;${start}:128px;width:8px;border-${start}:2px solid ${a(p.margin, 0.75)};border-${rtl ? "left" : "right"}:2px solid ${a(p.margin, 0.75)}}
.holes{position:absolute;top:0;bottom:0;${start}:40px;width:40px}
.holes i{position:absolute;left:0;width:40px;height:40px;border-radius:50%;background:${p.bg2};box-shadow:inset 0 3px 6px rgba(20,30,50,.28)}
.holes i:nth-child(1){top:200px}.holes i:nth-child(2){top:520px}.holes i:nth-child(3){top:840px}
.ttl{color:${p.ink}}
.hlbar{left:-.08em;right:-.08em;bottom:.08em;height:.52em;background:${a(p.highlight, 0.92)};mix-blend-mode:multiply;border-radius:.12em .3em .2em .1em;transform:scaleX(0) skewX(-6deg)}
body{--hl-ink:${p.ink}}
.kick{color:${p.margin};font-weight:${f.wStrong}}
.kl{background:${p.margin};height:3px}
.sub{color:${p.muted}}
.pts li{color:${p.text};font-weight:${f.wBody}}
.pts .mk .box{display:block;stroke:${p.ink};stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round}
.pts .mk .tick{display:block;stroke:${p.accent};stroke-width:7;stroke-linecap:round;stroke-linejoin:round}
.num{display:none}
.rail{background:repeating-linear-gradient(90deg,${a(p.ink, 0.45)} 0 14px,transparent 14px 26px);height:3px}
.railfill{background:${p.accent};height:4px}
.sn{color:${p.ink};font-family:"Rubik","${f.body}",sans-serif;font-weight:700;background:${p.bg};border-radius:50%}
.sn .ring{display:block}
.sn .ring circle{stroke:${p.accent};stroke-width:5;stroke-linecap:round}
.st .tx{color:${p.text}}
.big{color:${p.ink}}
.chapno{color:${p.accent};font-family:"Rubik",sans-serif;font-weight:700}
.opt{border-color:${a(p.ink, 0.35)};border-radius:14px;background:${p.bg}}
#wipe{background-color:${p.bg};background-image:linear-gradient(${a(p.grid, 0.2)} 1px,transparent 1px),linear-gradient(90deg,${a(p.grid, 0.2)} 1px,transparent 1px);background-size:36px 36px;box-shadow:0 0 70px rgba(25,35,60,.35)}
#pvid{filter:drop-shadow(5px 0 0 #fff) drop-shadow(-5px 0 0 #fff) drop-shadow(0 5px 0 #fff) drop-shadow(0 -5px 0 #fff) drop-shadow(0 16px 16px rgba(25,35,60,.3))}
#pdisc{background:#fff;box-shadow:0 14px 30px rgba(25,35,60,.28)}
#pring{border:6px solid #fff}
#grain{opacity:.07;mix-blend-mode:multiply}
#vig{background:radial-gradient(ellipse 80% 80% at 50% 50%,transparent 60%,rgba(40,50,80,.16))}
`,

  // Swiss Poster: each scene is a poster in one of three inks, huge condensed type, the presenter printed black-and-white on a cobalt disc.
  poster: (p, f, rtl, start) => `
html,body{background:${p.bg}}
.paper{position:absolute;inset:0;background:${p.bg}}
.scene{overflow:hidden}
.scene.tone-paper{background:${p.bg};color:${p.ink};--hl-bg:${p.ink};--hl-ink:#FFFFFF;--acc:${p.accent}}
.scene.tone-red{background:${p.bg2};color:${p.inkOn2};--hl-bg:${p.bg3};--hl-ink:#FFFFFF;--acc:${p.bg3}}
.scene.tone-ink{background:${p.bg3};color:${p.bg};--hl-bg:${p.accent};--hl-ink:#FFFFFF;--acc:${p.accent}}
.scene::after{content:"";position:absolute;${rtl ? "left" : "right"}:0;bottom:0;width:820px;height:520px;background-image:radial-gradient(circle,currentColor 32%,transparent 34%);background-size:16px 16px;opacity:.12;-webkit-mask-image:linear-gradient(${rtl ? "45deg" : "-45deg"},#000,transparent 70%);mask-image:linear-gradient(${rtl ? "45deg" : "-45deg"},#000,transparent 70%)}
.zone{gap:22px}
.ttl{line-height:.92;letter-spacing:0;text-transform:none}
.hlbar{top:.04em;bottom:.02em;left:-.04em;right:-.04em;background:var(--hl-bg)}
.hl{transition:none}
body{--hl-ink:#FFFFFF}
.kick{font-family:"Rubik","${f.body}",sans-serif;font-weight:700;font-size:30px;padding:6px 14px;background:currentColor}
.kick span:last-child{color:var(--hl-ink);mix-blend-mode:normal}
.scene.tone-paper .kick span:last-child{color:${p.bg}}
.scene.tone-red .kick span:last-child{color:${p.bg2}}
.scene.tone-ink .kick span:last-child{color:${p.bg3}}
.kl{display:none}
.sub{font-family:"Rubik","${f.body}",sans-serif;font-weight:500;font-size:42px}
.pts{gap:0}
.pts li{font-weight:700;font-size:48px;padding:16px 0;border-top:6px solid currentColor}
.pts li:last-child{border-bottom:6px solid currentColor}
.pts .mk{width:70px}
.num{font-family:"Rubik",sans-serif;font-weight:900;font-size:56px;color:var(--acc)}
.rail{height:10px;background:currentColor;opacity:.25;top:52px}
.railfill{background:var(--acc)}
.sn{width:104px;height:104px;background:currentColor;font-family:"Rubik",sans-serif;font-weight:900;font-size:60px}
.scene.tone-paper .sn span{color:${p.bg}}.scene.tone-red .sn span{color:${p.bg2}}.scene.tone-ink .sn span{color:${p.bg3}}
.st .tx{font-weight:700;font-size:42px}
.chapno{font-family:"Rubik",sans-serif;font-weight:900;color:var(--acc)}
.opt{border-width:5px}
#wipe{background:${p.bg2}}
#pvid{filter:grayscale(1) contrast(1.22) brightness(1.04) drop-shadow(14px 14px 0 ${a(p.bg3, 0.9)})}
#pdisc{background:${p.rare}}
#pring{border:8px solid ${p.bg3}}
#pslab{border-radius:50%;background:${p.rare}}
#grain{opacity:.12;mix-blend-mode:multiply}
#vig{display:none}
`,

  // Blueprint: Prussian-blue drafting paper, a fine grid, lines that draw, labels on leader lines, the presenter as detail A.
  blueprint: (p, f, rtl, start) => `
html,body{background:${p.bg2}}
#set{background:radial-gradient(ellipse 80% 75% at 50% 42%,${p.bg} 0%,${p.bg2} 100%)}
.grid{position:absolute;inset:-12%;transform-origin:50% 45%;background-image:linear-gradient(${a(p.line, 0.2)} 1.5px,transparent 1.5px),linear-gradient(90deg,${a(p.line, 0.2)} 1.5px,transparent 1.5px),linear-gradient(${a(p.line, 0.07)} 1px,transparent 1px),linear-gradient(90deg,${a(p.line, 0.07)} 1px,transparent 1px);background-size:150px 150px,150px 150px,30px 30px,30px 30px}
.reg{position:absolute;left:48px;top:48px;width:1920px;height:1080px;fill:none;stroke:${a(p.line, 0.55)};stroke-width:2}
.tblock{position:absolute;top:84px;${rtl ? "left" : "right"}:110px;display:flex;gap:0;border:1.5px solid ${a(p.line, 0.5)};font-family:"Heebo","${f.body}",sans-serif;font-size:20px;color:${p.muted};letter-spacing:.06em}
.tblock span{padding:8px 16px}.tblock span+span{border-${rtl ? "right" : "left"}:1.5px solid ${a(p.line, 0.5)}}
#scan{position:absolute;inset:0;opacity:0;background:linear-gradient(90deg,transparent 47%,${a(p.line, 0.28)} 50%,transparent 53%);pointer-events:none}
.ttl{color:${p.ink}}
.hlbar{left:0;right:0;bottom:-.02em;height:3px;background:${p.accent}}
.hlbar::before,.hlbar::after{content:"";position:absolute;top:-9px;width:3px;height:21px;background:${p.accent}}
.hlbar::before{left:0}.hlbar::after{right:0}
body{--hl-ink:${p.accent}}
.kick{color:${p.muted};font-weight:${f.wStrong};font-size:28px}
.kl{background:${p.line};height:2px;width:56px}
.sub{color:${p.muted}}
.pts{gap:14px}
.pts li{color:${p.ink};padding-bottom:14px;font-weight:${f.wBody}}
.pts .mk{width:40px;height:40px}
.pts .mk .node{display:block;fill:${p.accent}}
.num{display:none}
.lead{display:block;position:absolute;bottom:0;${start}:0;width:100%;height:2px;background:${a(p.line, 0.38)};transform-origin:${start} center}
.rail{height:2px;background:repeating-linear-gradient(90deg,${a(p.line, 0.6)} 0 10px,transparent 10px 18px)}
.railfill{background:${p.accent};height:3px}
.sn{border:2px solid ${p.line};color:${p.ink};font-family:"Heebo","${f.body}",sans-serif;font-weight:600;background:${p.bg}}
.sn .ring{display:block;inset:-12px;width:calc(100% + 24px);height:calc(100% + 24px)}
.sn .ring circle{stroke:${p.accent};stroke-width:2.5}
.st .tx{color:${p.ink}}
.big{color:${p.ink}}
.chapno{color:${p.accent}}
.opt{border:2px solid ${a(p.line, 0.6)}}
#pvid{filter:drop-shadow(0 0 1.6px ${a(p.line, 0.95)}) drop-shadow(0 26px 30px rgba(0,10,30,.45))}
#pdisc{background:${p.bg2}}
#pring{border:3px solid ${p.line};box-shadow:0 0 0 12px ${a(p.line, 0.08)}}
#plabel{font-family:"Heebo","${f.body}",sans-serif;font-weight:600;font-size:28px;color:${p.accent};border-bottom:2px solid ${p.accent};padding-bottom:6px;direction:${rtl ? "rtl" : "ltr"}}
#grain{opacity:.07;mix-blend-mode:overlay}
#vig{background:radial-gradient(ellipse 80% 75% at 50% 45%,transparent 60%,rgba(0,8,25,.45))}
`,
};
