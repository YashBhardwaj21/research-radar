import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
// Resolve prebuilt ToolNode/toolsCondition compatibly under moduleResolution: node
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ToolNode, toolsCondition } = require('@langchain/langgraph/prebuilt');
import { BaseMessage } from '@langchain/core/messages';
import { createReadTableTool, TrustedPaperAccessContext } from '../tools/readTable';
import { createSearchPaperElementsTool } from '../tools/searchPaperElements';

export const PaperEvidenceState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: (curr, next) => [...curr, ...next],
    default: () => [],
  }),
  paperId: Annotation<string>(),
});

export interface EvidenceAgentModel {
  bindTools(tools: any[], options?: Record<string, unknown>): {
    invoke(messages: BaseMessage[]): Promise<BaseMessage>;
  };
}

/**
 * Dedicated LangGraph workflow for paper evidence inspection.
 * Binds readTable + searchPaperElements to the model and executes them via ToolNode
 * with sequential tool invocation (parallel_tool_calls: false) and trusted caller context.
 */
export function buildPaperEvidenceWorkflow(deps: {
  model: EvidenceAgentModel;
  prisma: any;
  principal: TrustedPaperAccessContext;
}) {
  const readTableTool = createReadTableTool({
    prisma: deps.prisma,
    principal: deps.principal,
  });
  const searchElementsTool = createSearchPaperElementsTool({
    prisma: deps.prisma,
    principal: deps.principal,
  });

  const tools = [searchElementsTool, readTableTool];
  const boundModel = deps.model.bindTools(tools, { parallel_tool_calls: false });
  const toolNode = new ToolNode(tools);

  const callEvidenceAgent = async (state: typeof PaperEvidenceState.State) => {
    const response = await boundModel.invoke(state.messages);
    return { messages: [response] };
  };

  const graph = new StateGraph(PaperEvidenceState)
    .addNode('evidenceAgent', callEvidenceAgent)
    .addNode('tools', toolNode)
    .addEdge(START, 'evidenceAgent')
    .addConditionalEdges('evidenceAgent', toolsCondition, {
      tools: 'tools',
      __end__: END,
    })
    .addEdge('tools', 'evidenceAgent');

  return {
    app: graph.compile(),
    tools,
    toolNode,
  };
}
