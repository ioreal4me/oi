// 京东比价

const SECRET_KEY = "3E41D1331F5DDAFCD0A38FE2D52FF66F";
const CK_KEY = "manmanbuy_val";
const CACHE_KEY = "jd_price_cache";
const NOTIFY_KEY = "jd_price_notify_day";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 - mmbWebBrowse - ios";

export default async function (ctx) {
  const m = ctx.request.url.match(/product\/graphext\/(\d+)\.html/);
  if (!m) return;
  const itemId = m[1];
  const jdUrl = "https://item.jd.com/" + itemId + ".html";
  const html = await ctx.response.text();
  const today = dayString();

  const cache = readCache(ctx, today);
  if (Object.prototype.hasOwnProperty.call(cache.items, itemId)) {
    const cached = cache.items[itemId];
    return { body: cached ? inject(html, cached) : html };
  }

  let ck;
  try {
    ck = getCk(ctx);
  } catch (e) {
    notifyDaily(ctx, "京东比价", e.message);
    return { body: html };
  }

  try {
    const basic = checkRes(await mmb(ctx, ck, "https://apapia-history-weblogic.manmanbuy.com/basic/getItemBasicInfo", {
      methodName: "getHistoryInfoJava",
      searchKey: jdUrl,
      c_ctrl: "Tabs",
    }), "获取商品信息");

    const trendRes = checkRes(await mmb(ctx, ck, "https://apapia-history-weblogic.manmanbuy.com/history/v2/getHistoryTrend", {
      methodName: "getHistoryTrend2021",
      url: basic.result.url,
      spbh: basic.result.spbh,
      c_ctrl: "TrendDetailScene",
      callPos: "trend_detail",
      currentScene: "TrendDetailRecent",
      eventName: "查询商品历史价格",
      pagecFrom: "TrendHomeUnInput",
      chartStyleTest: "testA",
    }), "获取价格趋势");

    const remarkRes = checkRes(await mmb(ctx, ck, "https://apapia-history-weblogic.manmanbuy.com/history/priceRemark", {
      methodName: "priceRemarkJava",
      jiagequshiyh: trendRes.result.trend,
      c_ctrl: "TrendDetailScene",
    }), "获取价格备注");

    const keep = new Set(["当前到手价", "历史最低价", "618价格", "双11价格", "30天最低价", "60天最低价", "180天最低价"]);
    const list = ((remarkRes.remark && remarkRes.remark.ListPriceDetail) || []).filter((i) => keep.has(i.Name));
    const table = list.length ? priceHtml(list) : "";
    saveCache(ctx, cache, itemId, table);
    return { body: table ? inject(html, table) : html };
  } catch (e) {
    notifyDaily(ctx, "京东比价出现错误", String((e && e.message) || e));
    return { body: html };
  }
}

function dayString() {
  const now = new Date();
  return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
}

function readCache(ctx, today) {
  try {
    const c = JSON.parse(ctx.storage.get(CACHE_KEY) || "null");
    if (c && c.day === today && c.items) return c;
  } catch (e) {}
  return { day: today, items: {} };
}

function saveCache(ctx, cache, itemId, table) {
  cache.items[itemId] = table;
  try {
    ctx.storage.set(CACHE_KEY, JSON.stringify(cache));
  } catch (e) {}
}

function notifyDaily(ctx, title, body) {
  const today = dayString();
  if (ctx.storage.get(NOTIFY_KEY) === today) return;
  ctx.storage.set(NOTIFY_KEY, today);
  ctx.notify({ title, body });
}

function inject(html, table) {
  if (/<body[^>]*>/.test(html)) return html.replace(/<body[^>]*>/, (tag) => tag + table);
  if (html.indexOf("</body>") !== -1) return html.replace("</body>", table + "</body>");
  return html;
}

function getCk(ctx) {
  const raw = ctx.storage.get(CK_KEY);
  if (!raw) throw new Error("请先打开慢慢买APP，点获取ck");
  const params = parseQueryString(raw);
  if (!params.c_mmbDevId) throw new Error("慢慢买ck数据异常，请重新打开慢慢买APP获取");
  for (const k of ["c_ctrl", "methodName", "level", "t", "token"]) delete params[k];
  return params;
}

async function mmb(ctx, ck, apiUrl, payload) {
  const bodyObj = Object.assign({}, ck, payload, { t: Date.now().toString() });
  bodyObj.token = md5(encodeURIComponent(SECRET_KEY + customString(bodyObj) + SECRET_KEY)).toUpperCase();
  const resp = await ctx.http.post(apiUrl, {
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8", "User-Agent": UA },
    body: queryString(bodyObj),
  });
  return await resp.json();
}

function checkRes(res, desc) {
  if (!res || res.ok !== 1) throw new Error("慢慢买提示：" + ((res && res.msg) || desc + "失败"));
  return res;
}

function priceHtml(priceList) {
  const now = new Date();
  const today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  const rows = priceList.map((item) => {
    let date = item.Date || "-", diff = item.Difference || "";
    if (item.Name === "当前到手价") { date = today; diff = "仅供参考"; }
    const cls = diff.startsWith("↑") ? "up" : diff.startsWith("↓") ? "down" : "";
    return "<tr><td>" + item.Name + "</td><td>" + date + "</td><td>" + (item.Price || "") + "</td><td class=\"price-diff " + cls + "\">" + diff + "</td></tr>";
  }).join("");
  return "<div class=\"price-container\"><table class=\"price-table\"><thead><tr><th>类型</th><th>日期</th><th>价格</th><th>差价</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
    "<style>.price-container,.price-container table{font-family:\"PingFang SC\",\"Microsoft YaHei\",\"Helvetica Neue\",Helvetica,Arial,sans-serif;}.price-container{max-width:800px;margin:10px auto;padding:10px;font-size:13px;font-weight:bold;background:#FFF9F9;color:#333;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.05);}.price-table{width:100%;border-collapse:separate;border-spacing:0;border-radius:8px;overflow:hidden;}.price-table th{background:#e61a23;color:#fff;padding:12px;text-align:left;font-weight:bold;}.price-table td{padding:12px;border-bottom:1px solid #EEE;font-weight:bold;}.price-diff.up{color:#C91623;font-weight:bold;}.price-diff.down{color:#00aa00;font-weight:bold;}</style>";
}

function parseQueryString(qs) {
  const obj = {};
  for (const pair of qs.split("&")) {
    const i = pair.indexOf("=");
    if (i === -1) continue;
    obj[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1) || "");
  }
  return obj;
}

function queryString(obj) {
  return Object.keys(obj).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(obj[k])).join("&");
}

function customString(obj) {
  return Object.keys(obj)
    .filter((k) => obj[k] !== "" && k.toLowerCase() !== "token")
    .sort()
    .map((k) => k.toUpperCase() + String(obj[k]).toUpperCase())
    .join("");
}

// MD5（RFC 1321），按 UTF-8 字节计算，与 CryptoJS 的字符串输入行为一致
function md5(str) {
  const bytes = utf8Bytes(str);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 4; i++) bytes.push((bitLen >>> (8 * i)) & 0xff);
  for (let i = 0; i < 4; i++) bytes.push(0);

  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = [];
  for (let i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;

  for (let off = 0; off < bytes.length; off += 64) {
    const M = [];
    for (let j = 0; j < 16; j++) {
      const p = off + 4 * j;
      M.push(bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24));
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }

  return [a0, b0, c0, d0].map((w) => {
    let h = "";
    for (let i = 0; i < 4; i++) h += ((w >>> (8 * i)) & 0xff).toString(16).padStart(2, "0");
    return h;
  }).join("");
}

function utf8Bytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
        bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        continue;
      }
      bytes.push(0xef, 0xbf, 0xbd);
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      bytes.push(0xef, 0xbf, 0xbd);
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}
