// maunium-stickerpicker - 极简版：贴纸网格 + 上传按钮 + 自动刷新
import {html, render, Component} from "../lib/htm/preact.js"
import {Spinner} from "./spinner.js"
import * as widgetAPI from "./widget-api.js"

const PACKS_BASE_URL = "packs"
const params = new URLSearchParams(document.location.search)

// 云函数地址：widget URL 里用 ?api=https://xxx.workers.dev 指定
const API_BASE = (params.get("api") || "").replace(/\/$/, "")
const USE_API = !!API_BASE

let INDEX = `${PACKS_BASE_URL}/index.json`
if (params.has("config")) INDEX = params.get("config")

const supportedThemes = ["light", "dark", "black"]

function thumbURL(sticker) {
	const mediaId = (sticker.url || "").split("/").slice(-1)[0]
	if (sticker.custom && USE_API) return `${API_BASE}/api/thumb/${encodeURIComponent(mediaId)}`
	return `${PACKS_BASE_URL}/thumbnails/${mediaId}`
}

// 把图片文件压成指定边长的 PNG，返回 {blob, base64}
async function processImage(file, maxSize) {
	const bitmap = await createImageBitmap(file)
	const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
	const w = Math.max(1, Math.round(bitmap.width * scale))
	const h = Math.max(1, Math.round(bitmap.height * scale))
	const canvas = document.createElement("canvas")
	canvas.width = w
	canvas.height = h
	const ctx = canvas.getContext("2d")
	ctx.drawImage(bitmap, 0, 0, w, h)
	bitmap.close?.()
	const blob = await new Promise(res => canvas.toBlob(res, "image/png"))
	const dataUrl = canvas.toDataURL("image/png")
	return {blob, base64: dataUrl.split(",")[1], w, h}
}

class App extends Component {
	constructor(props) {
		super(props)
		this.defaultTheme = params.get("theme")
		this.state = {
			packs: [],
			loading: true,
			error: null,
			uploading: false,
			uploadError: null,
			theme: localStorage.mauStickerThemeOverride || this.defaultTheme,
		}
		if (!supportedThemes.includes(this.state.theme)) this.state.theme = "light"
		if (!supportedThemes.includes(this.defaultTheme)) this.defaultTheme = "light"
		this.stickersByID = new Map()
		this.sendSticker = this.sendSticker.bind(this)
		this.onUpload = this.onUpload.bind(this)
		this.reloadPacks = this.reloadPacks.bind(this)
		this.version = null
	}

	async loadPacks() {
		if (USE_API) {
			try {
				const res = await fetch(`${API_BASE}/api/packs`, {cache: "no-store"})
				if (!res.ok) throw new Error(`HTTP ${res.status}`)
				const {pack, version} = await res.json()
				this.version = version
				this.stickersByID = new Map(pack.stickers.map(s => [s.id, s]))
				this.setState({packs: [pack], loading: false, error: null})
			} catch (e) {
				// Worker 暂时不可达时退回静态贴纸包，至少面板不会空白
				this.loadStaticPacks()
			}
		} else {
			this.loadStaticPacks()
		}
	}

	loadStaticPacks() {
		fetch(INDEX, {cache: "no-cache"}).then(async indexRes => {
			if (indexRes.status >= 400) {
				this.setState({loading: false, error: indexRes.status !== 404 ? indexRes.statusText : null})
				return
			}
			const indexData = await indexRes.json()
			const loaded = []
			for (const packFile of indexData.packs) {
				const packRes = await fetch(`${PACKS_BASE_URL}/${packFile}`, {cache: "no-cache"})
				const packData = await packRes.json()
				for (const sticker of packData.stickers) this.stickersByID.set(sticker.id, sticker)
				loaded.push(packData)
			}
			this.setState({packs: loaded, loading: false, error: null})
		}, error => this.setState({loading: false, error: String(error)}))
	}

	reloadPacks() {
		this.setState({packs: [], loading: true})
		this.loadPacks()
	}

	componentDidMount() {
		document.documentElement.style.setProperty("--stickers-per-row", "4")
		this.loadPacks()
		if (USE_API) {
			this.pollTimer = setInterval(() => {
				fetch(`${API_BASE}/api/version`, {cache: "no-store"})
					.then(r => r.json())
					.then(({version}) => {
						if (this.version && version !== this.version) this.reloadPacks()
					})
					.catch(() => {})
			}, 4000)
		}
	}

	componentWillUnmount() {
		if (this.pollTimer) clearInterval(this.pollTimer)
	}

	async onUpload(evt) {
		const file = evt.target.files?.[0]
		evt.target.value = ""
		if (!file) return
		if (!file.type.startsWith("image/")) {
			this.setState({uploadError: "请选择图片文件"})
			return
		}
		this.setState({uploading: true, uploadError: null})
		try {
			// 1) 压缩图片：原图用于上传，缩略图较小
			const full = await processImage(file, 256)
			const thumb = await processImage(file, 128)

			// 2) 借 Element 登录态上传到 Matrix 拿 mxc://（无需 token）
			const mxc = await widgetAPI.uploadFile(full.blob)

			// 3) 交给云函数保存数据 + 缩略图并写回仓库
			const name = file.name.replace(/\.[^.]+$/, "") || "sticker"
			const res = await fetch(`${API_BASE}/api/sticker`, {
				method: "POST",
				headers: {"Content-Type": "application/json"},
				body: JSON.stringify({
					url: mxc,
					body: name,
					thumbBase64: thumb.base64,
					info: {
						w: full.w, h: full.h, size: full.blob.size, mimetype: "image/png",
						thumbnail_url: mxc,
						thumbnail_info: {w: thumb.w, h: thumb.h, size: 0, mimetype: "image/png"},
					},
				}),
			})
			if (!res.ok) throw new Error(`保存失败 HTTP ${res.status}`)
			// 4) 立即刷新列表（新贴纸马上出现，不用重启）
			await this.loadPacks()
			this.setState({uploading: false})
		} catch (e) {
			this.setState({uploading: false, uploadError: String(e.message || e)})
		}
	}

	sendSticker(evt) {
		const id = evt.currentTarget.getAttribute("data-sticker-id")
		const sticker = this.stickersByID.get(id)
		if (sticker) widgetAPI.sendSticker(sticker)
	}

	render() {
		const theme = `theme-${this.state.theme}`
		if (this.state.loading) {
			return html`<main class="spinner ${theme}"><${Spinner} size=${80} green/></main>`
		}
		if (this.state.error) {
			return html`<main class="error ${theme}"><h1>加载失败</h1><p>${this.state.error}</p></main>`
		}
		return html`
			<main class="has-content ${theme}">
				<div class="pack-list">
					${this.state.packs.map(pack => html`
						<div class="sticker-list">
							${pack.stickers.map(sticker => html`
								<${Sticker} key=${sticker.id} content=${sticker} send=${this.sendSticker}/>
							`)}
							${USE_API ? html`
								<div class="sticker upload-tile" title="添加贴纸">
									${this.state.uploading ? html`<span class="upload-spinner"/>` : html`<span class="upload-plus">+</span>`}
									<input type="file" accept="image/*" onChange=${this.onUpload}/>
								</div>
							` : null}
						</div>
					`)}
					${this.state.uploadError ? html`<div class="upload-error">${this.state.uploadError}</div>` : null}
				</div>
			</main>`
	}
}

const Sticker = ({content, send}) => html`
	<div class="sticker" onClick=${send} data-sticker-id=${content.id}>
		<img src=${thumbURL(content)} alt=${content.body} title=${content.body}/>
	</div>
`

render(html`<${App}/>`, document.body)
