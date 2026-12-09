const displayShader = `
    @vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        let points = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
        return vec4f(points[i], 0, 1);
    }

    @group(0) @binding(0) var frameSampler: sampler;
    @group(0) @binding(1) var frameTexture: texture_2d<f32>;

    @fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
        return textureSample(frameTexture, frameSampler, pixel.xy / viewSize);
    }
`;

// Use the SDK's Anime4K passes with our own stoppable frame loop.
export async function renderAnime4K(video, canvas, Pipeline, { signal, onFrame, onError }) {
    const adapter = await navigator.gpu?.requestAdapter();
    if (signal.aborted) return;
    if (!adapter) throw new Error("WebGPU adapter unavailable");

    const device = await adapter.requestDevice();
    if (signal.aborted) {
        device.destroy();
        return;
    }

    let context;
    let callbackId;
    signal.addEventListener("abort", () => {
        if (callbackId !== undefined) video.cancelVideoFrameCallback(callbackId);
        context?.unconfigure();
        device.destroy();
    }, { once: true });

    function reportError(error) {
        if (!signal.aborted) onError(error);
    }

    device.lost.then(info => reportError(new Error(info.message || "WebGPU device lost")));
    device.addEventListener("uncapturederror", event => reportError(event.error));

    device.pushErrorScope("validation");
    const nativeDimensions = { width: video.videoWidth, height: video.videoHeight };
    const targetDimensions = { width: canvas.width, height: canvas.height };
    const inputTexture = device.createTexture({
        size: [nativeDimensions.width, nativeDimensions.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const upscale = new Pipeline({ device, inputTexture, nativeDimensions, targetDimensions });
    const shader = device.createShaderModule({
        code: `const viewSize = vec2f(${canvas.width}.0, ${canvas.height}.0);\n${displayShader}`,
    });
    context = canvas.getContext("webgpu");
    if (!context) throw new Error("WebGPU canvas unavailable");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });

    const output = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: shader, entryPoint: "vertex" },
        fragment: { module: shader, entryPoint: "fragment", targets: [{ format }] },
    });
    const bindings = device.createBindGroup({
        layout: output.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: device.createSampler({ magFilter: "linear", minFilter: "linear" }) },
            { binding: 1, resource: upscale.getOutputTexture().createView() },
        ],
    });

    function drawFrame() {
        device.queue.copyExternalImageToTexture(
            { source: video }, { texture: inputTexture },
            [nativeDimensions.width, nativeDimensions.height],
        );
        const encoder = device.createCommandEncoder();
        upscale.pass(encoder);
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                loadOp: "clear",
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
                storeOp: "store",
            }],
        });
        pass.setPipeline(output);
        pass.setBindGroup(0, bindings);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
    }

    function nextFrame() {
        if (signal.aborted) return;
        try {
            if (video.readyState >= video.HAVE_CURRENT_DATA) drawFrame();
            callbackId = video.requestVideoFrameCallback(nextFrame);
        } catch (error) {
            reportError(error);
        }
    }

    // Draw once even when paused, and validate before replacing the native image.
    drawFrame();
    const [error] = await Promise.all([device.popErrorScope(), device.queue.onSubmittedWorkDone()]);
    if (signal.aborted) return;
    if (error) throw error;
    onFrame();
    callbackId = video.requestVideoFrameCallback(nextFrame);
}
