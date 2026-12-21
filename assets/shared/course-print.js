/* Central full-course export. Parts are read from the published course library,
   not from a fixed list. Source scripts run only in temporary same-origin frames. */
(() => {
"use strict";
const $=id=>document.getElementById(id);
const status=$("ag-print-status"), progress=$("ag-print-progress"), save=$("ag-print-save"), note=$("ag-print-note"), retry=$("ag-print-retry");
const holder=$("ag-print-parts"), cover=$("ag-print-cover"), toc=$("ag-print-toc");
const warnings=[];
const courseFile=new URLSearchParams(location.search).get("course")||"";
const timeLimit=(p,ms)=>Promise.race([Promise.resolve(p),new Promise(resolve=>setTimeout(resolve,ms))]);
const setStatus=(en,ar)=>status.textContent=en+" | "+ar;
function fail(message){setStatus("Export unavailable","تعذر تجهيز الملف");note.hidden=false;note.textContent=message;retry.hidden=false;save.disabled=true;$("ag-print-document").setAttribute("aria-busy","false")}
function frameFor(url){
 return new Promise((resolve,reject)=>{
  const frame=document.createElement("iframe");frame.className="ag-source-frame";frame.title="Course source";frame.setAttribute("aria-hidden","true");frame.tabIndex=-1;
  let done=false;
  const finish=error=>{if(done)return;done=true;clearTimeout(timer);frame.onload=null;if(error){frame.remove();reject(error)}else resolve(frame)};
  const check=()=>{try{const d=frame.contentDocument;if(!d||frame.contentWindow.location.href==="about:blank"||!d.querySelector("main"))return false;return true}catch{return false}};
  const timer=setTimeout(()=>check()?finish():finish(new Error("Could not load "+url.pathname)),45000);
  frame.onload=()=>{if(check())finish();else if(frame.contentWindow.location.href!=="about:blank")finish(new Error("Source page unavailable: "+url.pathname))};
  frame.onerror=()=>finish(new Error("Source page unavailable: "+url.pathname));frame.src=url.href;document.body.append(frame);
 });
}
function collectParts(doc,base){
 const library=doc.querySelector("[data-ag-pdf-library]");
 if(!library)throw new Error("Course export is not configured. | لم يضبط تصدير هذا المقرر.");
 if(doc.documentElement.classList.contains("ag-locked"))throw new Error("Open the course and enter its password first. | افتح المقرر وأدخل كلمة المرور أولا.");
 const prefix=library.dataset.coursePrefix,seen=new Set(),parts=[];
 if(!prefix)throw new Error("Missing course prefix");
 const pattern=new RegExp("^"+prefix.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"-(?:part|lecture)[0-9]+\\.html$","i");
 for(const a of library.querySelectorAll("a[href]")){
  if(a.closest("[hidden],[aria-disabled='true'],.planned,.locked,.disabled")||a.hasAttribute("disabled"))continue;
  const url=new URL(a.getAttribute("href"),base);
  if(url.origin!==location.origin||url.pathname.includes("..")||!pattern.test(url.pathname.split("/").pop())&&!a.hasAttribute("data-ag-pdf-part"))continue;
  if(!url.pathname.endsWith(".html")||seen.has(url.pathname))continue;seen.add(url.pathname);url.hash="";url.search="";
  const card=a.closest("article,.part-card")||a;
  const en=card.querySelector("h3[lang='en'],h2[lang='en'],h3,h2");
  const ar=card.querySelector("h2[lang='ar'],h3[lang='ar'],.ar[lang='ar'],.ar");
  parts.push({url,en:en?.textContent.trim()||"",ar:ar?.textContent.trim()||""});
 }
 if(!parts.length)throw new Error("No published parts found. | لا توجد أجزاء منشورة.");
 return {en:library.dataset.courseEn||doc.title,ar:library.dataset.courseAr||"",parts};
}
function splitSelectors(s){
 let list=[],start=0,depth=0,quote="",escape=false;
 for(let i=0;i<s.length;i++){const c=s[i];if(escape){escape=false;continue}if(c==="\\"){escape=true;continue}if(quote){if(c===quote)quote="";continue}if(c==="'"||c==='"'){quote=c;continue}if(c==="("||c==="[")depth++;else if(c===")"||c==="]")depth--;else if(c===","&&depth===0){list.push(s.slice(start,i));start=i+1}}
 list.push(s.slice(start));return list.map(x=>x.trim()).filter(Boolean);
}
function rewriteURLs(s,ids,base){
 return s.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g,(all,q,v)=>{
  v=v.trim();if(v[0]==="#")return 'url("#'+(ids.get(v.slice(1))||v.slice(1))+'")';
  if(/^(data:|blob:)/i.test(v))return all;
  try{return 'url("'+new URL(v,base).href+'")'}catch{return all}
 });
}
function rewriteSelector(sel,ids,scope){
 sel=sel.replace(/:root\b/g,".ag-source-html")
 .replace(/(^|[\s>+~,(])html(?=[:.#\[\s>+~),]|$)/gi,"$1.ag-source-html")
 .replace(/(^|[\s>+~,(])body(?=[:.#\[\s>+~),]|$)/gi,"$1.ag-source-body")
 .replace(/#([A-Za-z_][\w-]*)/g,(all,id)=>"#"+(ids.get(id)||id));
 return scope+" "+sel;
}
function scopedStyles(doc,ids,scope){
 const out=[];
 const walk=(rules,base)=>{
  for(const rule of rules){
   if(rule.type===1){const sels=splitSelectors(rule.selectorText).map(x=>rewriteSelector(x,ids,scope));if(sels.length)out.push(sels.join(",")+"{"+rewriteURLs(rule.style.cssText,ids,base)+"}")}
   else if(rule.type===4){const media=rule.media.mediaText.toLowerCase();if(media.split(",").some(x=>/^\s*(print|all)\s*$/.test(x)||/^\s*print\s+and\b/.test(x)))walk(rule.cssRules,base)}
   else if(rule.type===5){out.push(rewriteURLs(rule.cssText,ids,base))}
   else if(rule.type===12){if(CSS.supports(rule.conditionText))walk(rule.cssRules,base)}
   else if(rule.type===3&&rule.styleSheet){try{walk(rule.styleSheet.cssRules,rule.href||base)}catch{}}
  }
 };
 for(const sheet of doc.styleSheets){try{walk(sheet.cssRules,sheet.href||doc.baseURI)}catch{warnings.push("A source stylesheet could not be read: "+(sheet.href||"inline"))}}
 return out.join("\n");
}
function staticQuiz(doc,main,clone){
 if(main.querySelector(".print-quiz"))return;
 const quiz=main.querySelector("#quiz"),target=clone.querySelector("#quiz");
 if(!quiz||!target)return;
 const tabs=[...quiz.querySelectorAll("button[data-quiz]")],buttonQuestions=[...quiz.querySelectorAll(".q")].filter(x=>x.querySelector("button[onclick]"));
 if(!tabs.length&&!buttonQuestions.length)return;
 const section=document.createElement("section");section.className="ag-static-quiz";const title=quiz.querySelector("h2");if(title)section.append(document.importNode(title,true));
 const appendQuestions=items=>{for(const q of items){const card=document.createElement("div");card.className="ag-static-question";const c=document.importNode(q,true);
  c.querySelectorAll(".feedback,.explanation,.result").forEach(e=>e.remove());
  let index=0;
  for(const b of [...c.querySelectorAll("button")]){const p=document.createElement("p");p.className="ag-static-option";p.append(document.createTextNode(String.fromCharCode(65+index++)+") "));p.append(...b.childNodes);b.replaceWith(p)}
  index=0;for(const label of [...c.querySelectorAll("label")]){const inp=label.querySelector("input[type=radio]");if(!inp)continue;inp.remove();label.classList.add("ag-static-option");label.prepend(document.createTextNode(String.fromCharCode(65+index++)+") "))}
  c.querySelectorAll("input,button").forEach(e=>e.remove());card.append(c);section.append(card);
 }};
 if(tabs.length){for(const tab of tabs){tab.click();const h=quiz.querySelector("#quiz-title"),p=quiz.querySelector("#quiz-purpose");if(h)section.append(document.importNode(h,true));if(p)section.append(document.importNode(p,true));appendQuestions(quiz.querySelectorAll("#questions .question"))}}
 else appendQuestions(buttonQuestions);
 target.replaceWith(section);
}
function rewriteTree(root,ids,base){
 const references=new Set(["for","aria-labelledby","aria-describedby","aria-controls","aria-owns","headers","list","form"]);
 for(const el of [root,...root.querySelectorAll("*")]){
  if(el.id&&ids.has(el.id))el.id=ids.get(el.id);
  for(const attr of [...el.attributes]){
   const name=attr.name,value=attr.value;
   if(name.startsWith("on")){el.removeAttribute(name);continue}
   if(references.has(name)){el.setAttribute(name,value.split(/\s+/).map(x=>ids.get(x)||x).join(" "));continue}
   if(name==="href"||name==="xlink:href"){
    if(value.startsWith("#"))el.setAttribute(name,"#"+(ids.get(value.slice(1))||value.slice(1)));
    else if(/^(https?:|mailto:|tel:)/i.test(value)){}
    else if(value&&!/^javascript:/i.test(value)){try{el.setAttribute(name,new URL(value,base).href)}catch{}}
    else if(/^javascript:/i.test(value))el.removeAttribute(name);continue;
   }
   if(name==="src"||name==="poster"){if(value&&!/^(data:|blob:)/i.test(value))try{el.setAttribute(name,new URL(value,base).href)}catch{};continue}
   if(value.includes("url("))el.setAttribute(name,rewriteURLs(value,ids,base));
  }
 }
}
async function capturePart(part,i){
 const frame=await frameFor(part.url);
 try{
  const doc=frame.contentDocument,win=frame.contentWindow,main=doc.querySelector("main");
  if(doc.documentElement.classList.contains("ag-locked"))throw new Error("Part requires access: "+part.url.pathname);
  // Do not invoke the source beforeprint bidi mutation before math is stable.
  doc.querySelectorAll("details").forEach(x=>x.open=true);
  if(win.MathJax?.startup?.promise){try{await timeLimit(win.MathJax.startup.promise,20000)}catch{}}
  win.dispatchEvent(new win.Event("beforeprint"));
  await timeLimit(doc.fonts?.ready,7000);
  // Restore TeX using the actual MathItem, preserving inline/display distinction.
  // Never run a second source typeset pass on partially wrapped raw TeX.
  for(const item of Array.from(win.MathJax?.startup?.document?.math||[])){try{
   if(!item.math||!item.typesetRoot||!main.contains(item.typesetRoot))continue;
   const node=item.typesetRoot;
   const wrap=doc.createElement(item.display?"div":"span");
   wrap.className=item.display?"ag-export-display-tex":"ag-export-inline-tex";
   wrap.textContent=(item.display?"\\[":"\\(")+item.math+(item.display?"\\]":"\\)");
   node.replaceWith(wrap);
  }catch{}}
  const sourceImages=[...main.querySelectorAll("img")];sourceImages.forEach(x=>x.loading="eager");
  await timeLimit(Promise.all(sourceImages.map(x=>x.decode?.().catch(()=>{})||Promise.resolve())),8000);
  const clone=document.importNode(main,true);
  const dstImages=[...clone.querySelectorAll("img")];sourceImages.forEach((img,j)=>{if(!dstImages[j])return;dstImages[j].loading="eager";if(img.currentSrc){dstImages[j].src=img.currentSrc;dstImages[j].removeAttribute("srcset")}});
  const canvases=[...main.querySelectorAll("canvas")];[...clone.querySelectorAll("canvas")].forEach((c,j)=>{try{const img=document.createElement("img");img.src=canvases[j].toDataURL();img.alt=c.getAttribute("aria-label")||"Chart";img.style.maxWidth="100%";c.replaceWith(img)}catch{warnings.push("Canvas unavailable: "+part.url.pathname)}});
  staticQuiz(doc,main,clone);
  clone.querySelectorAll("script,style").forEach(x=>x.remove());
  clone.querySelectorAll("iframe,video").forEach(x=>{const p=document.createElement("p"),url=x.getAttribute("src");p.textContent=(x.title||"Multimedia | وسائط");if(url){const a=document.createElement("a");a.href=new URL(url,doc.baseURI).href;a.textContent=" — "+a.href;p.append(a)}x.replaceWith(p)});
  clone.querySelectorAll("details").forEach(x=>x.open=true);
  clone.querySelectorAll("input[type=radio],input[type=checkbox]").forEach(x=>{x.checked=false;x.removeAttribute("checked")});
  // MathJax SVGs may refer to a font cache outside the source main.
  const caches=[...doc.querySelectorAll("svg[id*='MJX-SVG']")].filter(x=>!main.contains(x)).map(x=>document.importNode(x,true));
  const root=document.createElement("section");root.className="ag-print-part";root.id="ag-print-part-"+(i+1);
  const html=document.createElement("div"),body=document.createElement("div");html.className="ag-source-html "+doc.documentElement.className;body.className="ag-source-body "+doc.body.className;body.append(clone);html.append(body);root.append(html);
  if(caches.length){const cache=document.createElement("div");cache.className="ag-source-cache";cache.append(...caches);body.prepend(cache)}
  const ids=new Map();root.querySelectorAll("[id]").forEach(x=>{if(x.id)ids.set(x.id,"agp"+(i+1)+"-"+x.id)});
  const styles=scopedStyles(doc,ids,"#"+root.id);
  rewriteTree(html,ids,doc.baseURI);
  const style=document.createElement("style");style.dataset.agPartStyle=String(i+1);style.textContent=styles;document.head.append(style);
  holder.append(root);
  part.en=part.en||main.querySelector("h1")?.textContent.trim()||"Part "+(i+1);
  part.ar=part.ar||main.querySelector(".hero [lang=ar]")?.textContent.trim()||"";
  const li=document.createElement("li"),a=document.createElement("a");a.href="#"+root.id;a.append(document.createTextNode(part.en));if(part.ar){const span=document.createElement("span");span.lang="ar";span.dir="rtl";span.textContent=part.ar;a.append(span)}li.append(a);toc.append(li);
 } finally {frame.remove()}
}

/* Render any remaining TeX in the assembled document with independent SVG glyphs.
   Native MathML and already-rendered MathJax nodes are left unchanged. */
function rawTex(root){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const found=[];let node;
 while((node=walker.nextNode())){
  if(node.parentElement?.closest("script,style,pre,code,kbd,samp,textarea,math,mjx-container,svg"))continue;
  if(/\\(?:\[|\(|begin\{)/.test(node.nodeValue))found.push(node);
 }
 return found;
}
// Remove bidi wrappers from raw TeX only; reunite split delimiters in prose.
function repairSplitTex(root){
 for(const e of [...root.querySelectorAll("bdi.ag-ltr-math,span.ag-ltr-math,bdi.math-inline,span.math-inline")].reverse()){
  if(e.querySelector("math,mjx-container,svg"))continue;
  if(/\\(?:\[|\]|\(|\)|[a-zA-Z])/.test(e.textContent)||/^[\\()[\]{}]+$/.test(e.textContent.trim())){
   e.replaceWith(document.createTextNode(e.textContent));
  }
 }
 root.normalize();
 // Rejoin a delimiter and its body separated by inline markup, without changing prose.
 for(const e of root.querySelectorAll("p,li,div,span")){
  if(e.closest("pre,code,math,mjx-container,svg,script,style")||e.querySelector("p,div,li,table,section,figure,math,mjx-container,svg"))continue;
  const t=e.textContent;
  if(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/.test(t)&&[...e.children].every(c=>c.matches("bdi,span,em,i,b,strong"))){
   if(e.children.length&&[...e.children].some(c=>/\\[()[\]]/.test(c.textContent)))e.textContent=t;
  }
 }
 root.normalize();
}
async function renderRemainingMath(){
 repairSplitTex(holder);
 let pending=rawTex(holder);
 if(!pending.length){if(holder.querySelector("mjx-merror,[data-mjx-error],[data-mml-node=\"merror\"]"))throw new Error("Invalid mathematical expression | تعبير رياضي غير صالح");return;}
 setStatus("Rendering mathematical equations","تنسيق المعادلات الرياضية");
 // Some Android browsers do not finish MathJax in an off-screen frame.
 // Use SVG with a local glyph cache, avoiding missing CHTML fonts and cross-frame references.
 window.MathJax={tex:{inlineMath:[["\\(","\\)"]],displayMath:[["\\[","\\]"]],processEnvironments:true},svg:{fontCache:"local"},startup:{typeset:false},options:{skipHtmlTags:["script","noscript","style","textarea","pre","code","annotation","annotation-xml","math","mjx-container","svg"]}};
 const sources=["https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg.js","https://unpkg.com/mathjax@3.2.2/es5/tex-svg.js"];
 let ready=false;
 for(const src of sources){
  try{
   await new Promise((resolve,reject)=>{
    const el=document.createElement("script");el.src=src;el.async=true;
    const timer=setTimeout(()=>{el.remove();reject(new Error("MathJax load timeout"))},30000);
    el.onload=()=>{clearTimeout(timer);resolve()};el.onerror=()=>{clearTimeout(timer);el.remove();reject(new Error("MathJax load failed"))};document.head.append(el);
   });
   if(window.MathJax?.startup?.promise)await Promise.race([window.MathJax.startup.promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error("MathJax startup timeout")),30000))]);
   if(typeof window.MathJax?.typesetPromise==="function"){ready=true;break}
  }catch{}
 }
 if(!ready)throw new Error("Mathematics renderer could not load. Check the connection and retry. | تعذر تحميل محرك المعادلات الرياضية. تحقق من الاتصال وأعد المحاولة.");
 await window.MathJax.typesetPromise([holder]);
 pending=rawTex(holder);
 if(pending.length||holder.querySelector("mjx-merror,[data-mjx-error],[data-mml-node=\"merror\"],g[data-mml-node=\"merror\"]"))throw new Error("Some equations could not be formatted; PDF export stopped to avoid raw LaTeX. | تعذر تنسيق بعض المعادلات؛ أوقف التصدير لتجنب ظهور أكواد LaTeX.");
}

async function prepare(){
 if(!/^[a-z0-9][a-z0-9-]*\.html$/i.test(courseFile)||courseFile==="course-print.html")throw new Error("Invalid course address. | عنوان المقرر غير صالح.");
 const courseURL=new URL(courseFile,location.href);$("ag-print-back").href=courseURL.href;
 const frame=await frameFor(courseURL);
 let course;try{course=collectParts(frame.contentDocument,courseURL)}finally{frame.remove()}
 document.title=course.en+" — Full Course PDF";
 $("ag-print-title-en").textContent=course.en;$("ag-print-title-ar").textContent=course.ar;
 $("ag-print-date").textContent=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Damascus",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date());
 cover.hidden=false;progress.max=course.parts.length;
 for(let i=0;i<course.parts.length;i++){setStatus("Preparing part "+(i+1)+" of "+course.parts.length,"تجهيز الجزء "+(i+1)+" من "+course.parts.length);await capturePart(course.parts[i],i);progress.value=i+1}
 await renderRemainingMath();
 // Lock SVG math dimensions to its own em/ex metrics; course figure rules
 // must never resize a math glyph to the width of a page.
 for(const m of holder.querySelectorAll("mjx-container")){
  const display=m.getAttribute("display")==="true"||!!m.closest(".ag-export-display-tex");
  m.classList.add(display?"ag-export-math-display":"ag-export-math-inline");
  m.style.setProperty("display",display?"block":"inline-block","important");
  m.style.setProperty("width","auto","important");
  m.style.setProperty("max-width","100%","important");
  m.style.setProperty("font-size","1em","important");
  m.style.setProperty("margin",display?".45em 0":"0","important");
  m.style.setProperty("vertical-align","baseline","important");
  m.style.setProperty("direction","ltr","important");
  m.style.setProperty("unicode-bidi","isolate","important");
  m.style.setProperty("color","#111","important");
  const svg=m.querySelector(":scope > svg");
  if(svg){
   const w=svg.getAttribute("width"),h=svg.getAttribute("height");
   if(w)svg.style.setProperty("width",w,"important");
   if(h)svg.style.setProperty("height",h,"important");
   svg.style.setProperty("display","inline-block","important");
   svg.style.setProperty("max-width",display?"100%":"none","important");
   svg.style.setProperty("min-width","0","important");
   svg.style.setProperty("margin","0","important");
   svg.style.setProperty("overflow","visible","important");
   svg.style.setProperty("color","#111","important");
   svg.style.setProperty("fill","currentColor","important");
   svg.style.setProperty("flex","none","important");
  }
 }
 // Preserve inline wrappers even under high-specificity inherited print rules.
 for(const e of holder.querySelectorAll(".ag-export-inline-tex,.ag-ltr-math,.math-inline")){
  if(e.closest("svg,math,mjx-container"))continue;
  e.style.setProperty("display","inline","important");
  e.style.setProperty("width","auto","important");
  e.style.setProperty("margin","0","important");
  e.style.setProperty("direction","ltr","important");
  e.style.setProperty("unicode-bidi","isolate","important");
 }

 await timeLimit(document.fonts?.ready,10000);
 const images=[...holder.querySelectorAll("img")];await timeLimit(Promise.all(images.map(x=>x.decode?.().catch(()=>{})||Promise.resolve())),10000);
 const failed=images.filter(x=>!x.complete||x.naturalWidth===0).length;
 if(failed)warnings.push(failed+" image(s) unavailable / صورة غير متاحة");
 setStatus("Ready — "+course.parts.length+" published parts","جاهز — جميع الأجزاء المنشورة ("+course.parts.length+")");
 note.hidden=false;note.textContent=supportsPageFooter() ? "Choose Save as PDF. The page number / total and export date appear in the custom footer. Disable browser Headers and footers to avoid duplicate numbering. | اختر حفظ بصيغة PDF. يظهر رقم الصفحة / العدد الكلي وتاريخ التصدير أسفل الصفحة. عطّل رؤوس الصفحات وتذييلاتها لتجنب تكرار الترقيم." : "Choose Save as PDF and ENABLE browser Headers and footers for page numbering. For the custom centered page number / total and date, use Chrome or Edge. | اختر حفظ بصيغة PDF وفعّل رؤوس الصفحات وتذييلاتها لإظهار أرقام الصفحات. للحصول على الترقيم المخصص في الوسط مع التاريخ استخدم Chrome أو Edge.";
 if(warnings.length)note.textContent+=" ⚠ "+[...new Set(warnings)].join(" · ");
 $("ag-print-document").setAttribute("aria-busy","false");save.disabled=false;
}
function supportsPageFooter(){
 const probe=document.createElement("style");probe.textContent="@page{@bottom-center{content:counter(page)}}";document.head.append(probe);
 try{return Array.from(probe.sheet.cssRules[0]?.cssRules||[]).some(rule=>rule.cssText.includes("@bottom-center"))}catch{return false}finally{probe.remove()}
}
function updatePrintStamp(){
 if(!supportsPageFooter())return;
 const now=new Date();
 const stamp=new Intl.DateTimeFormat("de-DE",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now).replace(",","");
 let style=document.getElementById("ag-print-page-stamp");
 if(!style){style=document.createElement("style");style.id="ag-print-page-stamp";document.head.append(style)}
 style.textContent='@media print{@page{@top-left{content:none}@top-center{content:none}@top-right{content:none}@bottom-left{content:none}@bottom-center{content:"الصفحة " counter(page) " من " counter(pages);direction:rtl;font:bold 10pt Arial;color:#286766}@bottom-right{content:none}}}';
}
window.addEventListener("beforeprint",updatePrintStamp);
save.addEventListener("click",()=>{updatePrintStamp();window.print()});retry.addEventListener("click",()=>location.reload());
prepare().catch(e=>fail(String(e.message||e)));
})();