// maunium-stickerpicker - widget/Element 通信封装
// 扩展 MSC4039 upload_file：widget 借用 Element 登录态上传图片，全程不需要 Matrix token。
let widgetId = null
let approvedCapabilities = null
const pending = new Map() // requestId -> {resolve, reject}
let requestSeq = 0

const ACTION = {
	Capabilities: "capabilities",
	UploadFile: "org.matrix.msc4039.upload_file",
	DownloadFile: "org.matrix.msc4039.download_file",
}

function post(action, data) {
	const requestId = `widget-${Date.now()}-${++requestSeq}`
	return new Promise((resolve, reject) => {
		pending.set(requestId, {resolve, reject})
		window.parent.postMessage({
			api: "fromWidget",
			action,
			requestId,
			widgetId,
			data,
		}, "*")
	})
}

function replyTo(request, response, origin) {
	window.parent.postMessage({ ...request, response }, origin)
}

window.onmessage = event => {
	if (!window.parent || !event.data) return
	const request = event.data
	if (!request.requestId || !request.action || request.api !== "toWidget") return

	if (widgetId) {
		if (request.widgetId && widgetId !== request.widgetId) return
	} else if (request.widgetId) {
		widgetId = request.widgetId
	}

	// 我们主动请求的响应
	if (pending.has(request.requestId)) {
		const p = pending.get(request.requestId)
		pending.delete(request.requestId)
		const response = request.response || {}
		if (response.error) p.reject(new Error(response.error.message || "widget error"))
		else p.resolve(response)
		return
	}

	let response
	if (request.action === "visibility") {
		response = {}
	} else if (request.action === "capabilities") {
		response = { capabilities: ["m.sticker", ACTION.UploadFile, ACTION.DownloadFile] }
		requestCapabilities()
	} else {
		response = { error: { message: "Action not supported" } }
	}
	replyTo(request, response, event.origin)
}

function requestCapabilities() {
	post(ACTION.Capabilities, {
		capabilities: ["m.sticker", ACTION.UploadFile, ACTION.DownloadFile],
	}).then(res => {
		if (Array.isArray(res.approvedCapabilities)) approvedCapabilities = res.approvedCapabilities
	}).catch(() => {})
}

export function hasUploadCapability() {
	if (!approvedCapabilities) return true // 未确定时乐观尝试
	return approvedCapabilities.includes(ACTION.UploadFile)
}

// 借用 Element 登录态上传 Blob/File，返回 mxc:// 地址
export async function uploadFile(blob) {
	const res = await post(ACTION.UploadFile, { file: blob })
	if (!res.content_uri) throw new Error("上传返回无 content_uri")
	return res.content_uri
}

export function sendSticker(content) {
	const data = {
		content: { ...content },
		name: content.body,
	}
	delete data.content.id
	const widgetData = {
		...data,
		description: content.body,
		file: content.filename ?? `${content.id}.png`,
	}
	delete widgetData.content.filename
	delete widgetData.content["net.maunium.telegram.sticker"]

	window.parent.postMessage({
		api: "fromWidget",
		action: "m.sticker",
		requestId: `sticker-${Date.now()}`,
		widgetId,
		data,
		widgetData,
	}, "*")
}
