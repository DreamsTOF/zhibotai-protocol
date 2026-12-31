/**
 * 协议层错误类型：protobuf 解码失败等上游响应问题在协议包内自持错误码，不依赖客户端仓。
 * why 轻量本地实现：原 @zbt/core 的 AppError 绑定桌面线格式错误码，自包含后协议包只保留 code 与 message。
 */
export declare class AppError extends Error {
    readonly code: string;
    readonly traceId?: string;
    constructor(code: string, message: string, options?: {
        cause?: unknown;
        traceId?: string;
    });
}
