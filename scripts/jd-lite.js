// JD-lite.js — 京东去广告脚本（测试版）
// 1. 去开屏广告；
// 2. 去消息页、我的页下面的推荐信息流；
// 3. 去首页右上角轮播和下拉二楼；
// 4. 逛页留「关注」分栏，删关注以外的分栏；
// 5. 去小红点、气泡和浮标。
// 6. 搜索精简。
function jdLite() {
const url = ($request && $request.url) || "";
if (typeof $response === "undefined") return $done({});
const body = $response && typeof $response.body === "string"? $response.body: "";
if (body.length < 10) return $done({});
if (url.includes("/mall/active/")) return h5Float();

// 按 URL 里的 functionId 查表，处理认识的接口，不认识的放行。
// uniformRecommend 认无后缀的消息页抽屉，带后缀的不处理。
// queryMessages 带版本后缀，用正则兜底。
// 响应不是 JSON 就直接放行。
const m = url.match(/[?&]functionId=([^&#]+)/);
let fid = m? m[1]: "";
try { fid = decodeURIComponent(fid);} catch (_) {}
const H = {
basicConfig, // 基础配置
start, // 开屏广告
uniformRecommend: recommend, // 消息页底部推荐抽屉
msgConfig, // 消息抽屉吸底和高度
welcomeHome, // 首页
personinfoBusiness: personinfo, // 我的页
jdDiscoveryFloorWithList: discovery, // 逛页分栏
hotSearchTerms, // 搜索页热榜
qryAppBabelFloors: babelFloors, // 特价页和新品页楼层
queryUpgradeMultiTab: babelTabs, // 特价页和新品页分栏
queryWechatDomainActivity_jsf: shareBubble // 商品页分享气泡
};
const handler = (Object.prototype.hasOwnProperty.call(H, fid) && H[fid]) ||
(/^queryMessages/.test(fid)? queryMessages: null); // 消息页推广红点
if (!handler) return $done({});
if (fid === "queryWechatDomainActivity_jsf" &&!/bubbleTextContent/.test(body)) return $done({});
if (fid === "hotSearchTerms" && !/"rankName"/.test(body)) return $done({});
const c = body.charAt(0) === "{"? "{": body.trimStart().charAt(0);
if (c!== "{") return $done({});
let obj;
try { obj = JSON.parse(body);} catch (_) { return $done({});}
if (!obj || typeof obj!== "object") return $done({});
let changed = false;
try { changed = handler(obj) === true;} catch (_) { changed = false;}
return $done(changed? { body: JSON.stringify(obj)}: {});

// del 用来删字段，比如删轮播和二楼。
// filt 用来筛楼层列表，比如去掉悬浮楼层。
// 改没改动会返回给脚本，没改就原样放行。
function del(o, keys) {
let hit = false;
if (o && typeof o === "object") for (const k of keys) if (k in o) { delete o[k]; hit = true;}
return hit;
}
function filt(o, k, keep) {
const a = o && o[k];
if (!Array.isArray(a)) return false;
const b = a.filter(keep);
if (b.length === a.length) return false;
o[k] = b;
return true;
}

// ── 启动 ──
// App 冷启动时先处理这一组。
// basicConfig 关掉 HTTPDNS 和加密，后面的处理才能读到响应。
// start 清掉开屏广告素材，冷启动不弹开屏。

// 1. 关 HTTPDNS，广告域名不会绕过规则。
// 2. 关加密，响应是明文，脚本能改。
// 3. 删私有通道开关，请求走普通 HTTPS。
// 4. 关闭：消息抽屉缓存、我的页推荐预加载、推送引导弹窗、特价标签提示、启动页开关。
function basicConfig(obj) {
const d = obj.data;
if (!d || typeof d!== "object") return false;
if (d.JDHttpToolKit && d.JDHttpToolKit.httpdns) { d.JDHttpToolKit.httpdns.httpdns = "0"; d.JDHttpToolKit.httpdns.dnsvip = "";}
if (d.JDHttpToolKit && d.JDHttpToolKit.dnsvipV6) d.JDHttpToolKit.dnsvipV6.dnsvip_v6 = "";
const fc = d.JDFoundationConfig;
if (fc && fc.NetworkConfig) { fc.NetworkConfig.encryptTransmission = "0"; fc.NetworkConfig.encryptFailedThreshold = 1;}
if (fc && fc.PhcEngineConfig) fc.PhcEngineConfig.phcEngineConfig = "0";
if (d.JDReact && d.JDReact.JDReactDNS) d.JDReact.JDReactDNS.switch = "0";
if (d.JDCart && d.JDCart.requestEncryption) d.JDCart.requestEncryption.isRequestBodyEncrypt = "0";
const s = d.JDSearch;
if (s && s.couponEncryptBodySwitcher) s.couponEncryptBodySwitcher.shouldOpenEncrypt = "0";
if (s && s.searchRequest) s.searchRequest.isEncryptBody = "0";
// 消息页底部推荐抽屉（source 101）本地缓存张数改 0，不然接口回空了还显示上次的
const cc = d.JDUniformRecommend && d.JDUniformRecommend.cacheCardCount;
if (cc && cc.value && typeof cc.value === "object") cc.value["101"] = "0";
if (d.JDMyJd && d.JDMyJd.recommendPreloadSwitchV15110) d.JDMyJd.recommendPreloadSwitchV15110.value = "0";
const msg = d.JDMessage;
if (msg && msg.pushguide) { msg.pushguide.popUpTimes = "0"; msg.pushguide.requestTimes = "0"; msg.pushguide.pushDialogStyle4 = "0";}
if (d.JDXView && d.JDXView.TejiaTabTip && d.JDXView.TejiaTabTip.config) d.JDXView.TejiaTabTip.config.disable = true;
if (d.JDXView && d.JDXView.xviewLaunchReqOptA2) d.JDXView.xviewLaunchReqOptA2.close = 1;
if (d.JDCronet) del(d.JDCronet, ["enc_switch", "enc_businessTask"]);
return true;
}

// 清除：images、data。
// 归零：showTimesDaily。
function start(obj) {
let ch = false;
if (Array.isArray(obj.images) && obj.images.length) { obj.images = []; ch = true;}
if (Array.isArray(obj.data) && obj.data.length) { obj.data = []; ch = true;}
if ("showTimesDaily" in obj && obj.showTimesDaily!== 0) { obj.showTimesDaily = 0; ch = true;}
return ch;
}

// ── 首页 ──
// 首页本体、搜索页、顶部的特价 / 新品页。

// 删除：右上角轮播、下拉二楼、搜索推广图标、悬浮层、活动日历、顶部大背景图、皮肤配置、轮播楼层、悬浮楼层。
function welcomeHome(obj) {
let ch = false;
for (const o of [obj, obj.data]) {
if (!o || typeof o !== "object") continue;
if (del(o, ["promotionTabs", "searchIcon", "floatLayer", "pullDownFloor", "calender", "topBgImgBig", "skinConfig"])) ch = true;
if (Array.isArray(o.webViewFloorList) && o.webViewFloorList.length) { o.webViewFloorList = []; ch = true; }
if (filt(o, "floorList", (fl) => !(fl && /^(?:topRotate|searchIcon|photoCeiling|bottomXview|float|ruleFloat|xview|popWindow|tabBarAtmosphere)$/.test(String(fl.type || ""))))) ch = true;
}
return ch;
}

// 清除：热榜整表。
function hotSearchTerms(obj) {
if (!Array.isArray(obj.data) || !obj.data.length) return false;
obj.data = [];
return true;
}

// 去掉特价页和新品页底部浮标。
function babelFloors(obj) {
let ch = false;
for (const o of [obj, obj.data]) {
if (!o || typeof o !== "object") continue;
if (Array.isArray(o.floatLayerList) && o.floatLayerList.length) { o.floatLayerList = []; ch = true; }
if (del(o, ["floatLayer"])) ch = true;
if (filt(o, "floorList", (f) => !(f && f.template === "floatLayer"))) ch = true;
}
return ch;
}

// 去掉特价页和新品页引导浮标。
function babelTabs(obj) {
let ch = del(obj, ["beckonLayerConfig"]);
const mt = obj.upgradeMultiTab;
if (mt && mt.tabConfig && del(mt.tabConfig, ["beckonLayerConfig"])) ch = true;
return ch;
}

// 去掉新品页右下角「赢明星红包」浮标。
function h5Float() {
const mark = "window.__react_data__ = ";
const st = body.indexOf(mark);
const a = st < 0 ? -1 : st + mark.length;
const b = a < 0 ? -1 : body.indexOf("\n", a);
if (b <= a) return $done({});
let raw = body.slice(a, b).trimEnd();
const semi = raw.endsWith(";");
if (semi) raw = raw.slice(0, -1);
let d = null;
try { d = JSON.parse(raw); } catch (_) { d = null; }
const ad = d && d.activityData;
if (!ad || !Array.isArray(ad.floorList)) return $done({});
const isFloat = (f) => f && f.template === "floatLayer";
if (!ad.floorList.some(isFloat) && !(Array.isArray(ad.floatLayerList) && ad.floatLayerList.length)) return $done({});
ad.floorList = ad.floorList.filter((f) => !isFloat(f));
if (Array.isArray(ad.orderedFloorList)) ad.orderedFloorList = ad.orderedFloorList.filter((f) => !isFloat(f));
ad.floatLayerList = [];
if ("haveFloatLayer" in ad) ad.haveFloatLayer = false;
const json = JSON.stringify(d).replace(/<\//g, "<\\/").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
return $done({ body: body.slice(0, a) + json + (semi ? ";" : "") + body.slice(b) });
}

// ── 逛 ──

// 逛页留「关注」分栏，删关注以外的分栏，清关注分栏的红点。
function discovery(obj) {
if (!Array.isArray(obj.indexBanner)) return false;
const kept = obj.indexBanner.filter((b) => b && String(b.title || "").trim() === "关注");
if (!kept.length || kept.length === obj.indexBanner.length) return false;
kept[0].redPointStatus = 0;
obj.indexBanner = kept; obj.defaultTabId = String(kept[0].id); obj.redShowTabId = "";
return true;
}

// ── 消息 ──
// 底部推荐抽屉和推广标签红点。

// 清空消息页底部推荐抽屉。
function recommend(obj) {
if (/[?&]appid=MessageCenter(?:&|$)/i.test(url)) {
for (const k of Object.keys(obj)) delete obj[k];
Object.assign(obj, { code: "0", hasNext: false, wareInfoList: [], floors: [], data: [], list: []});
return true;
}
const isMsg = (obj.tabTnInfo && JSON.stringify(obj.tabTnInfo).includes("recommend_message_tab")) ||
("userFlagInfo" in obj && "isRetry" in obj && "title" in obj);
if (!isMsg) return false;
obj.wareInfoList = []; obj.tabs = []; obj.hasNext = false; delete obj.interactiveTab;
return true;
}

// 藏起消息页底部推荐抽屉。
function msgConfig(obj) {
const ab = obj.abtestResultMap;
let ch = false;
if (ab && ab.feedStickyBottom && ab.feedStickyBottom.result && ab.feedStickyBottom.result.hitFeedStickyBottom === "1") { ab.feedStickyBottom.result.hitFeedStickyBottom = "0"; ch = true;}
if (ab && ab.feedHeightTest && ab.feedHeightTest.result && ab.feedHeightTest.result.feedHeight!== "0") { ab.feedHeightTest.result.feedHeight = "0"; ch = true;}
return ch;
}

// 清掉「优惠」「互动」两个推广标签的红点。
function queryMessages(obj) {
let ch = false;
const isPromo = (x) => x && (/^(?:Promotion|Interact)$/.test(String(x.tabName)) ||
String(x.accountType) === "2" || String(x.accountType) === "12" ||
x.tabId === "1_2" || x.tabId === "1_12");
if (Array.isArray(obj.topTabList)) {
for (const p of obj.topTabList.filter(isPromo)) {
if (p.bubblesCount || p.redPoint || p.oldBubblesCount || p.oldRedPoint) ch = true;
p.bubblesCount = 0; p.oldBubblesCount = 0; p.redPoint = false; p.oldRedPoint = false;
}
}
return ch;
}

// ── 我的 ──
// 下面推荐信息流和红点气泡。

// 去掉我的页下面的推荐信息流、红点、气泡、弹窗和设置图标上的「工具」气泡。
function personinfo(obj) {
const DROP = new Set(["recommendfloor", "recommendFloor", "recommendFloorTN"]);
const POP = ["titleBarIconBubble", "titleBarIconBubbleHeadGp"];
let ch = false;
const clean = (floors) => {
if (!Array.isArray(floors)) return floors;
const out = [];
for (const f of floors) {
if (!f || typeof f!== "object") continue;
if (DROP.has(String(f.mId || "")) || DROP.has(String(f.refId || ""))) { ch = true; continue;}
const d = f.data;
if (d && typeof d === "object") {
if (del(d, POP)) ch = true;
if (Array.isArray(d.commonTips) && d.commonTips.length) { d.commonTips = []; ch = true;}
if (Array.isArray(d.commonWindows) && d.commonWindows.length) { d.commonWindows = []; ch = true;}
const td = d.tnData;
if (td && typeof td === "object" && del(td, ["redDotList"])) ch = true;
const nav = d.topNavigationBar;
if (nav && Array.isArray(nav.settingInfos)) {
for (const s of nav.settingInfos) if (s && s.redDot && s.redDot.bubbleText) { delete s.redDot; ch = true;}
}
}
out.push(f);
}
return out;
};
if (Array.isArray(obj.floors)) obj.floors = clean(obj.floors);
if (obj.others && Array.isArray(obj.others.floors)) obj.others.floors = clean(obj.others.floors);
if (del(obj, POP)) ch = true;
return ch;
}

// ── 商品页 ──

// 去掉商品页分享键上的「领福利」气泡。
function shareBubble(obj) {
const d = obj.data;
if (!d || typeof d!== "object" ||!d.bubbleTextContent) return false;
d.bubbleTextContent = ""; d.redDotStatus = 0; d.hitActivity = false; d.isHitActivity = false;
return true;
}

}
// 入口：跑主函数，任何意外都放行原响应，绝不卡住 App。
try { jdLite();} catch (_) { $done({});}
