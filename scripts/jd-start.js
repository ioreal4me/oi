// 只处理 functionId=start 的开屏配置：清空开屏图片和数据，其余原样放行
function main() {
  try {
    var url = ($request && $request.url) || "";
    if (url.indexOf("functionId=start") === -1) return $done({});
    var body = $response && typeof $response.body === "string" ? $response.body : "";
    if (!body || body.trim().charAt(0) !== "{") return $done({});
    var obj;
    try { obj = JSON.parse(body); } catch (e) { return $done({}); }
    if (!obj || typeof obj !== "object") return $done({});
    var ch = false;
    if (Array.isArray(obj.images) && obj.images.length) { obj.images = []; ch = true; }
    if (Array.isArray(obj.data) && obj.data.length) { obj.data = []; ch = true; }
    if ("showTimesDaily" in obj && obj.showTimesDaily !== 0) { obj.showTimesDaily = 0; ch = true; }
    return $done(ch ? { body: JSON.stringify(obj) } : {});
  } catch (e) {
    return $done({});
  }
}
main();
