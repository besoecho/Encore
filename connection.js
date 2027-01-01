const ctx = () => SillyTavern.getContext();
const encoder = new TextEncoder();
let memory, account;
export const secure = () => !!(globalThis.crypto?.subtle && globalThis.indexedDB);
async function identity() {
    // Keep settings scoped to the Tavern account even when the browser is shared.
    if (!account) account = import('/scripts/user.js').catch(() => null);
    const mod = await account;
    if (mod?.accountsEnabled && !mod.currentUser?.handle) throw Error('等待酒馆账号加载后再试。');
    if (mod?.getCurrentUserHandle) return mod.getCurrentUserHandle();
    const c = ctx();
    if (!c.extensionSettings.encoreDeviceId) {
        c.extensionSettings.encoreDeviceId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('.');
        c.saveSettingsDebounced();
    }
    return c.extensionSettings.encoreDeviceId;
}
async function db(mode, fn) {
    const storage = await new Promise((resolve,reject)=>{
        const req = indexedDB.open('encore-device',1);
        req.onupgradeneeded = () => req.result.createObjectStore('local');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
    });
    try {
        return await new Promise((resolve,reject)=>{
            const tx = storage.transaction('local',mode);
            const req = fn(tx.objectStore('local'));
            tx.oncomplete = () => resolve(req.result);
            tx.onabort = () => reject(tx.error);
        });
    } finally { storage.close(); }
}
const read = id => db('readonly', s=>s.get(id));
const write = (id, data) => db('readwrite', s=>s.put(data,id));
export async function backup(owner, value) {
    const id = ['backup',await identity(),owner];
    return value === undefined ? read(id) : write(id,value);
}
const params = (id,address,iv) => ({name:'AES-GCM',iv,additionalData:encoder.encode(JSON.stringify([id,address]))});
export function baseUrl(value) {
    let url;
    try { url = new URL(value.trim()); } catch { throw Error('请输入完整的 API 基础地址。'); }
    const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if (!(url.protocol==='https:' || local && url.protocol==='http:') || url.search || url.hash ||
        url.username || url.password) throw Error('请用 HTTPS 基础地址，不含密钥或查询参数。本机地址可用 HTTP。');
    return url.href.replace(/\/+$/,'').replace(/\/(chat\/completions|models)$/,'');
}
export async function settings() {
    const id = await identity();
    if (memory?.id === id) return memory;
    let saved;
    try { saved = await read(['api',id]); } catch { throw Error('浏览器存储不可用，请允许网站存储。'); }
    return { id, address:saved?.address || '', model:saved?.model || '', remember:!!saved?.cipher,
        exists:!!saved?.cipher, enabled:!!saved?.enabled && !!saved?.cipher };
}
export async function tokenFor(config) {
    if (config.id !== await identity()) throw Error('账号已变更，请重新打开设置。');
    if (memory?.id === config.id && memory.address === config.address) return memory.token;
    try {
        const data = await read(['api',config.id]);
        if (!data?.cipher || data.address !== config.address) return '';
        const raw = await crypto.subtle.decrypt(params(config.id,data.address,data.iv),data.key,data.cipher);
        return new TextDecoder().decode(raw);
    } catch { throw Error('无法读取本机密钥，请重新输入。'); }
}
export async function configure(config, token, clear=false) {
    const id = await identity();
    if (id !== config.id) throw Error('账号已经切换。');
    const address = config.address ? baseUrl(config.address) : '';
    const model = config.model.trim();
    const data = {address, model, enabled:!clear && config.enabled};
    if (!clear && (!address || !model || !token)) throw Error('请填写基础地址、模型和 API Key。');
    if (!clear && config.remember) {
        if (!secure()) throw Error('请用 localhost 或 HTTPS 打开酒馆以加密保存密钥。');
        const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt(params(id,address,iv),key,encoder.encode(token));
        Object.assign(data,{key,iv,cipher});
    }
    try { await write(['api',id],data); }
    catch { throw Error('本机存储失败，请允许网站存储后重试。'); }
    memory = !clear && !config.remember ? {id,...data,token,exists:true,remember:false} : null;
    if (data.cipher && await tokenFor({id,address}) !== token) throw Error('密钥回读失败，请重新保存。');
}
export async function api(config,token,messages,signal) {
    if (!token) throw Error('请先保存独立 API Key。');
    const url = baseUrl(config.address);
    const body = {chat_completion_source:'custom',custom_url:url,secret_id:'encore-local-only',
        custom_include_headers:JSON.stringify({Authorization:'Bearer '+token})};
    if (messages) Object.assign(body,{model:config.model.trim(),messages,stream:false});
    let response, result;
    try {
        response = await fetch('/api/backends/chat-completions/'+(messages?'generate':'status'),{
            method:'POST',headers:ctx().getRequestHeaders(),body:JSON.stringify(body),signal,
        });
        if (response.ok) result = await response.json();
    } catch { throw Error(signal?.aborted?'请求已取消或超时。':'网络异常，请检查酒馆连接。'); }
    if (!response.ok || !result || result.error) throw Error('接口请求失败（HTTP '+response.status+'），请检查地址、模型和密钥。');
    if (!messages) {
        const models = result.data?.map?.(m=>m?.id)?.filter(m=>typeof m==='string');
        if (!models?.length) throw Error('未获取到模型，可直接填写模型名。');
        return models.sort();
    }
    const text = result.choices?.[0]?.message?.content;
    if (typeof text!=='string' || !text.trim()) throw Error('模型未返回文字。');
    return text;
}
