/* MIT. Loopback-only, in-memory demonstration service. No dependencies or business DB. */
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {dirname,resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url)),sessions=new Map();
function session(req){let key=req.headers['x-demo-session']||'anonymous';if(!sessions.has(key))sessions.set(key,{requests:0,writes:0,readbacks:0,accepted:[],orders:new Map()});return sessions.get(key)}
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
// 首次响应、同号请求和查单共享同一份明细，断线后仍能恢复被拒项。
function result(order,lookup=false){
  if(order.unknown&&(!lookup||order.polls<2)){
    return {status:lookup?'pending':'unknown',requestId:order.key,accepted:[],errors:{}}
  }
  return {status:'accepted',requestId:order.key,accepted:order.accepted,errors:order.errors,limits:order.limits}
}
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(u.pathname.startsWith('/api/')){const s=session(req);if(req.method==='GET'&&u.pathname==='/api/warehouse'){const name=u.searchParams.get('name');await new Promise(r=>setTimeout(r,name==='慢仓'?450:50));return json(res,200,{available:!!name&&!['关闭仓','停用仓'].includes(name)})}if(req.method==='GET'&&u.pathname==='/api/counters')return json(res,200,{requests:s.requests,writes:s.writes,readbacks:s.readbacks,accepted:s.accepted});if(req.method==='GET'&&u.pathname==='/api/orders'){s.readbacks++;const order=s.orders.get(u.searchParams.get('key'));if(!order)return json(res,200,{status:'not_found',accepted:[]});order.polls++;return json(res,200,result(order,true))}if(req.method==='POST'&&u.pathname==='/api/orders'){s.requests++;let text='';for await(const chunk of req){text+=chunk;if(text.length>20000)return json(res,413,{message:'申请过大'})}const body=JSON.parse(text);if(body.scenario==='viewer')return json(res,403,{message:'当前角色没有配送写入权限'});if(body.scenario==='server-error')return json(res,503,{message:'服务暂不可用，本次未接纳任何项目'});if(!body.key||!Array.isArray(body.items)||!body.contact?.includes('@')||!body.warehouse||['关闭仓','停用仓'].includes(body.warehouse))return json(res,422,{message:'字段校验失败'});
if(s.orders.has(body.key))return json(res,200,result(s.orders.get(body.key)));
const accepted=[],errors={},limits={};
for(const item of body.items){if(!['A-51','A-52'].includes(item.id)||!Number.isInteger(item.qty)||item.qty<1||item.qty>99){errors[item.id]='数量不合法';continue}if(s.accepted.includes(item.id))continue;if(body.scenario==='partial-unknown'&&item.id==='A-52'&&item.qty>4){limits[item.id]=4;errors[item.id]='库存只剩 4 件';continue}accepted.push(item.id);s.accepted.push(item.id);s.writes++}const unknown=body.scenario==='partial-unknown'&&accepted.includes('A-52');
const order={key:body.key,accepted,errors,limits,unknown,polls:0};
s.orders.set(body.key,order);
return json(res,200,result(order))
}return json(res,404,{message:'未找到接口'})}if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end()}const path=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/workspaces.html':u.pathname));if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403);return res.end()}const data=await readFile(path);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'}[extname(path)]||'application/octet-stream'),'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:data)}catch(e){json(res,e.code==='ENOENT'?404:400,{message:e.code==='ENOENT'?'未找到文件':'请求无效'})}});
const port=Number(process.env.OIL_DEMO_PORT||0);server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({url:`http://127.0.0.1:${server.address().port}`,root,node:process.version,execPath:process.execPath,scope:'synthetic in-memory only'})));for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>server.close(()=>process.exit(0)));
