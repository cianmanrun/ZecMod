import fs from "node:fs/promises";
import path from "node:path";
const base="/ZecMod";
const root=process.cwd();
const dirs=await fs.readdir(root,{withFileTypes:true});
const routes=(await Promise.all(dirs.filter(d=>d.isDirectory()&&!d.name.startsWith(".")).map(async d=>await fs.access(path.join(d.name,"index.html")).then(()=>d.name).catch(()=>null)))).filter(Boolean);
for(const name of ["",...routes]){
 const file=path.join(name,"index.html");
 const html=(await fs.readFile(file,"utf8"))
 .replace(/<script[^>]+src="\/(?:~flock\.js|__l5e\/events\.[^"]+)"[^>]*><\/script>/g,"")
 .replace(/(href|src)="\/([^"]*)"/g,(whole,attr,tail)=>{
   if(tail.startsWith("/")||tail.startsWith(base.slice(1)+"/"))return whole;
   return attr+'="'+base+'/'+tail+'"';
 })
 .replace(/"\/assets\//g,'"'+base+'/assets/');
 await fs.writeFile(file,html);
}
for(const name of await fs.readdir("assets")){
 if(!name.endsWith(".js"))continue;
 const file=path.join("assets",name);
 const initial=await fs.readFile(file,"utf8");
 const tick=String.fromCharCode(96);
 const text=initial.replaceAll(tick+"/assets/",tick+base+"/assets/")
 .replaceAll(tick+"/__l5e/",tick+base+"/__l5e/")
 .replaceAll(tick+"/favicon.png"+tick,tick+base+"/favicon.png"+tick)
 .replace("basepath:"+tick+tick+",serializationAdapters","basepath:"+tick+base+tick+",serializationAdapters")
 .replace("N_=function(e){return"+tick+"/"+tick+"+e}","N_=function(e){return"+tick+base+"/"+tick+"+e}")
 .replace("href:"+tick+"/"+tick+",onClick:","href:"+tick+base+"/"+tick+",onClick:");
 if(text!==initial)await fs.writeFile(file,text);
}
await fs.writeFile(".nojekyll","");
console.log("Prepared "+(routes.length+1)+" pages at "+base+"/");
