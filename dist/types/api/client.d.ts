import { ChatSDKConfig, ProjectResponse, TemplateResponse, APIResponse } from '../types';
export declare class APIClient {
    private baseUrl;
    private token?;
    constructor(config: ChatSDKConfig);
    private request;
    getProject(projectId: string): Promise<ProjectResponse>;
    getTemplate(templateId: string, language?: string): Promise<TemplateResponse>;
    getProjectTemplates(projectId: string): Promise<APIResponse>;
    sendMessage(projectId: string, userId: string, content: string, messageType?: string): Promise<APIResponse>;
    joinProject(projectId: string, userId: string, username: string): Promise<APIResponse>;
    leaveProject(projectId: string, userId: string): Promise<APIResponse>;
    getSimulationData(projectId: string, userId: string, language?: string): Promise<APIResponse>;
    getSimulationMessages(projectId: string, userId: string, since?: string, limit?: number, language?: string): Promise<APIResponse>;
    sendUserMessage(projectId: string, userId: string, username: string, content: string, messageType?: string): Promise<APIResponse>;
    triggerAIReply(projectId: string, userId: string, username: string, content: string, messageType?: string): Promise<APIResponse>;
    setToken(token: string): void;
    setBaseUrl(baseUrl: string): void;
}
//# sourceMappingURL=client.d.ts.map