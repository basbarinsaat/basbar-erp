const fs=require('fs'),path=require('path'),ts=require('typescript');const mods=new Map();
function bundle(p){
 if(mods.has(p))return;mods.set(p,'');
 let s=fs.readFileSync(p,'utf8');
 if(p.endsWith('/supabase/client.ts'))s='exports.createClient=()=>({from:()=>({select:()=>({eq:async()=>({data:[]})})}),rpc:async(n,b)=>({data:n==="trade_desk"?window.fixture:b.op==="index"?{admin:true,cards:{},series:{}}:{fields:{},protected:{},items:[],version:0},error:null})})';
 if(/\.tsx?$/.test(p))s=ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText;
 s=s.replace(/process\.env\.NODE_ENV/g,'"production"').replace(/require\((["'])([^"']+)\1\)/g,(original,quote,k)=>{
 if(require('module').builtinModules.includes(k))return '({})';let q;if(k.startsWith('.')){q=path.resolve(path.dirname(p),k);q=[q,q+'.ts',q+'.tsx',q+'.js'].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile())}else if(k==='fflate'){q=path.resolve('node_modules/fflate/umd/index.js')}else q=require.resolve(k,{paths:[path.dirname(p)]});bundle(q);return 'require('+JSON.stringify(q)+')'});
 mods.set(p,s);
}
const entries=['react','react-dom/client',path.resolve('src/components/TradeDesk.tsx')].map(k=>require.resolve(k,{paths:[process.cwd()]}));entries.forEach(bundle);
fs.writeFileSync(process.argv[2],'var modules={'+[...mods].map(([k,v])=>JSON.stringify(k)+':function(module,exports,require){'+v+'\n}').join(',')+'};var cache={};function req(k){if(!cache[k]){cache[k]={exports:{}};modules[k](cache[k],cache[k].exports,req)}return cache[k].exports}window.mount=(mod)=>{const R=req('+JSON.stringify(entries[0])+');window.r=window.r||req('+JSON.stringify(entries[1])+').createRoot(document.getElementById("root"));const D=req('+JSON.stringify(entries[2])+');window.r.render(R.createElement(D.default,{key:mod,company:"test",name:"Test şirketi",area:0,module:mod,exit:()=>{}}));};');
