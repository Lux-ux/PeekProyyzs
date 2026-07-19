import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


WIDTH = 1600
HEIGHT = 900
BACKGROUND = "#F4F6F8"
PANEL = "#FFFFFF"
TEXT = "#17202A"
MUTED = "#5D6875"
LINE = "#D9DEE5"
BLUE = "#2474E5"
GREEN = "#16835B"
ORANGE = "#D67A12"
RED = "#C63B3B"
PURPLE = "#7452B8"

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs" / "assets" / "peekpro-setup"
FONT_REGULAR = Path("C:/Windows/Fonts/msyh.ttc")
FONT_BOLD = Path("C:/Windows/Fonts/msyhbd.ttc")


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_BOLD if bold else FONT_REGULAR), size)


def text_width(draw: ImageDraw.ImageDraw, text: str, text_font: ImageFont.FreeTypeFont) -> int:
    left, _, right, _ = draw.textbbox((0, 0), text, font=text_font)
    return right - left


def wrap_text(draw: ImageDraw.ImageDraw, text: str, text_font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    lines: list[str] = []
    current = ""
    tokens = re.findall(r"[A-Za-z0-9_./\\:{}()\"'=-]+|\s+|.", text)
    for token in tokens:
        if "\n" in token:
            lines.append(current)
            current = ""
            continue
        candidate = current + token
        if current and text_width(draw, candidate, text_font) > max_width:
            lines.append(current.rstrip())
            current = token.lstrip()
        else:
            current = candidate
        if current and text_width(draw, current, text_font) > max_width:
            overflow = current
            current = ""
            for character in overflow:
                candidate = current + character
                if current and text_width(draw, candidate, text_font) > max_width:
                    lines.append(current.rstrip())
                    current = character.lstrip()
                else:
                    current = candidate
    if current:
        lines.append(current)
    return lines


def draw_wrapped(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    text_font: ImageFont.FreeTypeFont,
    fill: str,
    max_width: int,
    line_gap: int = 8,
) -> int:
    x, y = xy
    lines = wrap_text(draw, text, text_font, max_width)
    line_height = text_font.size + line_gap
    for index, line in enumerate(lines):
        draw.text((x, y + index * line_height), line, font=text_font, fill=fill)
    return len(lines) * line_height


def base_canvas(title: str, subtitle: str) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGB", (WIDTH, HEIGHT), BACKGROUND)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, WIDTH, 104), fill=PANEL)
    draw.line((0, 103, WIDTH, 103), fill=LINE, width=2)
    draw.text((56, 28), title, font=font(38, True), fill=TEXT)
    draw.text((56, 76), subtitle, font=font(18), fill=MUTED)
    draw.text((1238, 40), "PeekPro 新手配置", font=font(22, True), fill=BLUE)
    draw.text((56, 856), "PeekPro 新手一键配置图文教程 · 2026-07-19", font=font(17), fill=MUTED)
    return image, draw


def rounded_card(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], accent: str = BLUE) -> None:
    draw.rounded_rectangle(box, radius=8, fill=PANEL, outline=LINE, width=2)
    x1, y1, _, y2 = box
    draw.rounded_rectangle((x1, y1, x1 + 9, y2), radius=5, fill=accent)


def step_card(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    number: str,
    title: str,
    detail: str,
    accent: str = BLUE,
) -> None:
    rounded_card(draw, box, accent)
    x1, y1, x2, _ = box
    draw.ellipse((x1 + 28, y1 + 26, x1 + 76, y1 + 74), fill=accent)
    number_font = font(24, True)
    number_width = text_width(draw, number, number_font)
    draw.text((x1 + 52 - number_width / 2, y1 + 34), number, font=number_font, fill="#FFFFFF")
    draw.text((x1 + 94, y1 + 27), title, font=font(25, True), fill=TEXT)
    draw_wrapped(draw, (x1 + 30, y1 + 94), detail, font(20), MUTED, x2 - x1 - 60, 10)


def callout(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], text: str, accent: str) -> None:
    x1, y1, x2, y2 = box
    draw.rounded_rectangle(box, radius=8, fill="#FFFFFF", outline=accent, width=3)
    draw.rectangle((x1, y1, x1 + 12, y2), fill=accent)
    draw_wrapped(draw, (x1 + 34, y1 + 22), text, font(21, True), TEXT, x2 - x1 - 58, 8)


def save(image: Image.Image, filename: str) -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    image.save(OUTPUT / filename, format="PNG", optimize=True)


def platform_overview() -> None:
    image, draw = base_canvas("三平台配置能力总览", "先选平台，再按对应路径操作，不混用本地包")
    columns = [
        ("Windows", BLUE, ["管理员运行", "本地/在线接口", "音乐下载助手", "本地 DS 服务"]),
        ("Android", GREEN, ["全部文件权限", "本地包目录", "LX 音源脚本", "Forward 插件"]),
        ("iOS", PURPLE, ["自签文件访问", "在线接口", "TMDB", "主题 .txt 导入"]),
    ]
    start_x = 56
    card_width = 472
    for index, (name, accent, items) in enumerate(columns):
        x1 = start_x + index * (card_width + 34)
        box = (x1, 150, x1 + card_width, 690)
        rounded_card(draw, box, accent)
        draw.text((x1 + 34, 182), name, font=font(34, True), fill=accent)
        for item_index, item in enumerate(items):
            y = 270 + item_index * 86
            draw.ellipse((x1 + 38, y + 2, x1 + 62, y + 26), fill=accent)
            draw.text((x1 + 82, y - 5), item, font=font(23, True), fill=TEXT)
        warning = "可自动化最多" if name == "Windows" else ("需手动授权" if name == "Android" else "签名和导入必须手动")
        callout(draw, (x1 + 30, 606, x1 + card_width - 30, 666), warning, accent)
    callout(draw, (56, 728, 1544, 824), "推荐顺序：安装与权限 → 接口 → TMDB → 音乐/弹幕 → Forward → 主题 → 完成检查", ORANGE)
    save(image, "01-platform-overview.png")


def windows_prerequisites() -> None:
    image, draw = base_canvas("Windows 开始前检查", "四项都通过，再导入接口或运行本地服务")
    cards = [
        ("1", "默认路径", "推荐安装到 C:\\Program Files\\PeekPro", BLUE),
        ("2", "管理员运行", "右键 PeekPro → 以管理员身份运行", GREEN),
        ("3", "路径命名", "自定义安装路径不要包含中文", ORANGE),
        ("4", "接口类型", "优先 .md5、T4、Python/JS；Windows 的 JAR 源可能不可用", PURPLE),
    ]
    positions = [(56, 150, 772, 402), (828, 150, 1544, 402), (56, 432, 772, 684), (828, 432, 1544, 684)]
    for card, position in zip(cards, positions):
        step_card(draw, position, card[0], card[1], card[2], card[3])
    callout(draw, (56, 724, 1544, 824), "首页出现“请求失败: -1”时，先换成可读的直连接口或 T4，不要反复导入同一套 JAR 配置。", RED)
    save(image, "02-windows-prerequisites.png")


def windows_local_service() -> None:
    image, draw = base_canvas("Windows 本地接口流程", "本地服务速度快，但默认只能本机或局域网使用")
    steps = [
        ("1", "解压服务包", "放到无中文、不会移动的固定目录"),
        ("2", "启动服务", "双击 start_server.bat；掉线后重新启动"),
        ("3", "复制地址", "终端显示本机地址和端口，例如 192.168.x.x"),
        ("4", "导入 PeekPro", "设置 → 接口配置 → 填入本地服务地址"),
        ("5", "打开后台", "主页下滑到配置，选择第一个“扫码配置”"),
        ("6", "完成验证", "检查首页、搜索、详情、播放和站源排序"),
    ]
    for index, step in enumerate(steps):
        row = index // 3
        col = index % 3
        x1 = 56 + col * 506
        y1 = 150 + row * 270
        step_card(draw, (x1, y1, x1 + 468, y1 + 230), step[0], step[1], step[2], [BLUE, GREEN, ORANGE][col])
    callout(draw, (56, 710, 1544, 824), "后台菜单通常包含网盘、站源、弹幕、T4/CMS；右上角先导出备份，再做批量调整。", PURPLE)
    save(image, "03-windows-local-service.png")


def tmdb_setup() -> None:
    image, draw = base_canvas("TMDB 推荐页配置", "Access Token 属于私密凭据，只粘贴到自己的 PeekPro")
    steps = [
        ("1", "进入设置", "设置 → TMDB 配置 → Access Token 旁点击“获取”"),
        ("2", "申请令牌", "注册并登录 TMDB，创建 API 访问令牌"),
        ("3", "粘贴保存", "把 API Read Access Token 粘贴到 PeekPro"),
        ("4", "选择代理", "Proxy 1 或 Proxy 2 选一个可用项并保存"),
        ("5", "开启推荐", "返回设置 → 追剧推荐设置 → 启用电影推荐"),
        ("6", "验收", "推荐页出现海报、详情和演员信息"),
    ]
    for index, step in enumerate(steps):
        row = index // 3
        col = index % 3
        x1 = 56 + col * 506
        y1 = 150 + row * 270
        step_card(draw, (x1, y1, x1 + 468, y1 + 230), step[0], step[1], step[2], [BLUE, GREEN, PURPLE][col])
    callout(draw, (56, 710, 1544, 824), "不要把 Access Token 发到群聊、截图或公开仓库。推荐页空白时先切换代理，再检查令牌是否复制完整。", RED)
    save(image, "04-tmdb-setup.png")


def forward_widget() -> None:
    image, draw = base_canvas("Forward 推荐页插件", "适用于 Windows 和 Android；iOS 不作为推荐方案")
    steps = [
        ("1", "先配 TMDB", "Forward 依赖 TMDB Token 和推荐页基础配置"),
        ("2", "打开管理", "设置 → 追剧推荐设置 → 管理 Forward Widgets"),
        ("3", "复制链接", "从插件站复制以 .js 结尾的插件链接"),
        ("4", "手动添加", "粘贴链接 → 添加；网页不能直接替你写入 PeekPro"),
        ("5", "选择插件", "回到推荐页顶部，选择刚添加的插件"),
        ("6", "失效处理", "无内容或报错就停用并更换，不重复刷新"),
    ]
    for index, step in enumerate(steps):
        row = index // 3
        col = index % 3
        x1 = 56 + col * 506
        y1 = 150 + row * 270
        step_card(draw, (x1, y1, x1 + 468, y1 + 230), step[0], step[1], step[2], [BLUE, GREEN, ORANGE][col])
    callout(draw, (56, 710, 1544, 824), "插件属于第三方脚本，链接和功能可能失效。只添加来源明确、可审阅的 .js 链接。", RED)
    save(image, "05-forward-widget.png")


def android_files() -> None:
    image, draw = base_canvas("Android 本地包与文件权限", "目录和权限错误是本地包无法识别的首要原因")
    steps = [
        ("1", "授予权限", "手机设置中搜索“所有文件访问权限”，允许 PeekPro"),
        ("2", "解压本地包", "解压后检查目录内包含 php-scripts 等内容"),
        ("3", "放入固定目录", "/storage/emulated/0/peekpro/；需要时覆盖同名文件"),
        ("4", "重新打开应用", "彻底退出 PeekPro 后重新启动"),
    ]
    positions = [(56, 150, 772, 402), (828, 150, 1544, 402), (56, 432, 772, 684), (828, 432, 1544, 684)]
    for card, position, accent in zip(steps, positions, [BLUE, GREEN, ORANGE, PURPLE]):
        step_card(draw, position, card[0], card[1], card[2], accent)
    callout(draw, (56, 724, 1544, 824), "原指南提示：鸿蒙 4.2 以下系统无法使用该本地包。遇到目录不可见时先检查权限，不要重复解压多份。", RED)
    save(image, "06-android-files.png")


def android_music() -> None:
    image, draw = base_canvas("Android 音乐环境与音源", "运行环境、数据源模式和 LX 音源必须同时正确")
    steps = [
        ("1", "准备环境", "把音乐运行环境解压到 /storage/emulated/0/peekpro/"),
        ("2", "切换数据源", "音乐 → 设置 → 数据源模式 → 脚本"),
        ("3", "管理脚本", "脚本管理 → 本地文件，或添加在线链接"),
        ("4", "导入 LX 音源", "脚本必须调用 lx.send(\"inited\", {sources})"),
        ("5", "重启 PeekPro", "新环境或音源导入后必须重启应用"),
        ("6", "验收", "热搜、搜索、播放、封面和歌词都要正常"),
    ]
    for index, step in enumerate(steps):
        row = index // 3
        col = index % 3
        x1 = 56 + col * 506
        y1 = 150 + row * 270
        step_card(draw, (x1, y1, x1 + 468, y1 + 230), step[0], step[1], step[2], [GREEN, BLUE, PURPLE][col])
    callout(draw, (56, 710, 1544, 824), "MusicFree 的 module.exports 插件不能直接导入 PeekPro。混淆脚本无法完整审计，只在理解风险后使用。", RED)
    save(image, "07-android-music.png")


def ios_boundaries() -> None:
    image, draw = base_canvas("iOS 配置边界", "先开启签名包的文件访问，再判断功能是否可用")
    groups = [
        ("可直接配置", GREEN, ["TMDB Access Token", "在线接口", "内置主题", "主题 .txt 导入"]),
        ("满足条件后手动导入", ORANGE, ["弹幕环境", "音乐运行环境", "LX 音源", "本地脚本文件"]),
        ("不作为可用方案", RED, ["PHP / Python 本地包", "Android 本地包", "Forward 插件", "无人值守一键配置"]),
    ]
    for index, (title, accent, items) in enumerate(groups):
        x1 = 56 + index * 506
        rounded_card(draw, (x1, 150, x1 + 468, 690), accent)
        draw.text((x1 + 32, 182), title, font=font(29, True), fill=accent)
        for item_index, item in enumerate(items):
            y = 278 + item_index * 86
            draw.ellipse((x1 + 38, y + 2, x1 + 62, y + 26), fill=accent)
            draw.text((x1 + 82, y - 5), item, font=font(22, True), fill=TEXT)
    callout(draw, (56, 724, 1544, 824), "签名与文件访问必须由用户本人确认。不要通过教程绕过系统安全，也不要把签名证书或账号交给第三方。", PURPLE)
    save(image, "08-ios-boundaries.png")


def theme_import() -> None:
    image, draw = base_canvas("首页主题选择与导入", "先用内置 12 套主题，再从接近目标的模板修改")
    steps = [
        ("1", "打开入口", "实验室 → 首页主题"),
        ("2", "选择内置主题", "直接预览 12 套不同结构和风格"),
        ("3", "导入文件", "右上角导入图标 → 选择自定义主题"),
        ("4", "iOS 文件名", "iOS 导入前把主题文件后缀改为 .txt"),
        ("5", "检查预览", "先做语法检查，再确认分类、筛选和卡片"),
        ("6", "命名保存", "为主题命名并保存；保留原文件作为备份"),
    ]
    for index, step in enumerate(steps):
        row = index // 3
        col = index % 3
        x1 = 56 + col * 506
        y1 = 150 + row * 270
        step_card(draw, (x1, y1, x1 + 468, y1 + 230), step[0], step[1], step[2], [PURPLE, BLUE, GREEN][col])
    callout(draw, (56, 710, 1544, 824), "主题只改变首页呈现，不会自动增加数据源、播放能力或接口权限。", ORANGE)
    save(image, "09-theme-import.png")


def fit_image(source: Image.Image, size: tuple[int, int]) -> Image.Image:
    target_width, target_height = size
    ratio = min(target_width / source.width, target_height / source.height)
    resized = source.resize((int(source.width * ratio), int(source.height * ratio)), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", size, "#E9EDF2")
    x = (target_width - resized.width) // 2
    y = (target_height - resized.height) // 2
    canvas.paste(resized, (x, y))
    return canvas


def music_downloader() -> None:
    image, draw = base_canvas("PeekPro 音乐下载助手", "Windows x64 成品已发布，音源失效时可自行更换")
    search_path = ROOT / "output" / "design-qa" / "app-search-results-final.png"
    source_path = ROOT / "output" / "design-qa" / "app-sources-final.png"
    if not search_path.exists() or not source_path.exists():
        raise FileNotFoundError("缺少音乐下载助手验证截图")
    search_image = fit_image(Image.open(search_path).convert("RGB"), (700, 470))
    source_image = fit_image(Image.open(source_path).convert("RGB"), (700, 470))
    image.paste(search_image, (56, 168))
    image.paste(source_image, (844, 168))
    draw.rounded_rectangle((56, 150, 756, 658), radius=8, outline=LINE, width=2)
    draw.rounded_rectangle((844, 150, 1544, 658), radius=8, outline=LINE, width=2)
    draw.text((76, 668), "1. 搜索歌曲或导入链接", font=font(22, True), fill=BLUE)
    draw.text((470, 668), "2. 选择音质并加入队列", font=font(22, True), fill=GREEN)
    draw.text((864, 668), "3. 音源管理中导入或更换 LX 脚本", font=font(22, True), fill=PURPLE)
    callout(draw, (56, 724, 1544, 824), "下载入口：GitHub Release v0.1.0。批量任务默认只下载音频；请仅下载自己有权保存的内容。", ORANGE)
    save(image, "10-music-downloader.png")


def main() -> None:
    platform_overview()
    windows_prerequisites()
    windows_local_service()
    tmdb_setup()
    forward_widget()
    android_files()
    android_music()
    ios_boundaries()
    theme_import()
    music_downloader()
    print(f"Generated 10 tutorial images in {OUTPUT}")


if __name__ == "__main__":
    main()
