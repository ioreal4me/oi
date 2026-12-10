// 移除 Spotify 首页信息流（casita/v1/home/*）中的广告区块。
// 响应是 protobuf：字段 1 包裹区块列表，每个区块都是一个
// 字段 1 消息，其第一个字段是标题头（"spotify:section:<id>|<name>"），其后是
// 一个内容字段，字段号标识区块类型。广告区块按名称识别（如
// "brand-ad"，即快捷方式下方显示的视频 HPTO），或按内容字段识别
// （20：品牌广告，21：旧版首页广告）。整个区块会被丢弃，
// 外层包裹随之重新编码；任何意外情况都原样放行。

const AD_NAME = /\|(?:brand-ad|hpto|[a-z0-9-]*-ad)$/;
const AD_FIELDS = new Set([20, 21]);

function readVarint(buf, pos) {
  let value = 0;
  let shift = 0;
  for (;;) {
    if (pos >= buf.length) throw new Error("truncated varint");
    const byte = buf[pos++];
    value += (byte & 0x7f) * Math.pow(2, shift);
    if ((byte & 0x80) === 0) return { value, pos };
    shift += 7;
  }
}

function writeVarint(value) {
  const out = [];
  while (value >= 0x80) {
    out.push((value % 0x80) | 0x80);
    value = Math.floor(value / 0x80);
  }
  out.push(value);
  return out;
}

// 读取区块消息的标题头名称和内容字段号。
function describeSection(section) {
  let r = readVarint(section, 0);
  if (r.value !== 0x0a) return null; // 标题头必须是字段 1，且为长度分隔类型
  r = readVarint(section, r.pos);
  const headerEnd = r.pos + r.value;
  const header = section.subarray(r.pos, headerEnd);
  let name = "";
  for (let i = 0; i < header.length; i++) name += String.fromCharCode(header[i]);
  let contentField = -1;
  if (headerEnd < section.length) {
    const key = readVarint(section, headerEnd);
    contentField = Math.floor(key.value / 8);
  }
  return { name, contentField };
}

function isAd(info) {
  return info !== null && (AD_NAME.test(info.name) || AD_FIELDS.has(info.contentField));
}

function stripAds(body) {
  // 顶层：字段 1（键 0x0a）包裹区块列表。
  let r = readVarint(body, 0);
  if (r.value !== 0x0a) return null;
  r = readVarint(body, r.pos);
  const listStart = r.pos;
  const listEnd = listStart + r.value;
  if (listEnd > body.length) return null;

  const kept = [];
  let removed = 0;
  let pos = listStart;
  while (pos < listEnd) {
    const itemStart = pos;
    const key = readVarint(body, pos);
    if ((key.value & 7) !== 2) return null;
    const len = readVarint(body, key.pos);
    const dataStart = len.pos;
    const itemEnd = dataStart + len.value;
    if (itemEnd > listEnd) return null;
    const item = body.subarray(itemStart, itemEnd);
    const info = key.value === 0x0a ? describeSection(body.subarray(dataStart, itemEnd)) : null;
    if (isAd(info)) {
      removed++;
      console.log(`Spotify Home: removed section ${info.name.slice(info.name.indexOf("|") + 1)}`);
    } else {
      kept.push(item);
    }
    pos = itemEnd;
  }
  if (removed === 0) return null;

  const newListLen = kept.reduce((n, item) => n + item.length, 0);
  const prefix = [0x0a].concat(writeVarint(newListLen));
  const tail = body.subarray(listEnd);
  const out = new Uint8Array(prefix.length + newListLen + tail.length);
  out.set(prefix, 0);
  let off = prefix.length;
  for (const item of kept) {
    out.set(item, off);
    off += item.length;
  }
  out.set(tail, off);
  return out;
}

try {
  const body = $response.body;
  const bytes = body instanceof Uint8Array ? body : new Uint8Array(body);
  const out = stripAds(bytes);
  if (out) {
    $done({ body: out });
  } else {
    console.log("Spotify Home: no ad section found");
    $done({});
  }
} catch (e) {
  console.log(`Spotify Home: response left unchanged (${e})`);
  $done({});
}
