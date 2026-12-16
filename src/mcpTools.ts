import { createForgeReleaseAdapter } from './adapters/forgeAdapter';
import { createMcpToolHandlers } from './service/mcpHandlers';
import { ReleaseService } from './service/releaseService';

export { createMcpToolHandlers };

const liveTools = createMcpToolHandlers(new ReleaseService(createForgeReleaseAdapter()));

export const evaluateReleaseGateTool = liveTools.evaluateReleaseGateTool;
export const detectDeployDriftTool = liveTools.detectDeployDriftTool;
export const correlatePrContextTool = liveTools.correlatePrContextTool;
export const triageIncidentBlastTool = liveTools.triageIncidentBlastTool;
