import { Edge, Fingerprint } from './storage';

type GraphNode = { x: number; y: number };
type EdgeData = { cost: number; heading: number };

// CHANGED: We now accept the stepMultiplier to scale the instruction dynamically
const generateTurnInstruction = (currentHeading: number, targetHeading: number, steps: number, nextNode: string, stepMultiplier: number): string => {
    let diff = targetHeading - currentHeading;
    while (diff <= -180) diff += 360;
    while (diff > 180) diff -= 360;

    let action = "";
    if (Math.abs(diff) < 30) action = "Walk straight for";
    else if (diff >= 30 && diff <= 150) action = "Turn right and walk";
    else if (diff <= -30 && diff >= -150) action = "Turn left and walk";
    else action = "Turn around and walk";

    const cleanNodeName = nextNode.replace(/([A-Z])/g, ' $1').trim();

    // MATHEMATICALLY SCALE THE STEPS
    const personalizedSteps = Math.round(steps * stepMultiplier);

    return `${action} ${personalizedSteps} steps towards ${cleanNodeName}.`;
};

export interface RouteResult {
    route: string[];
    totalSteps: number;
    instructions: string[];
    error?: string;
}

export const getAvailableDestinations = (fingerprints: Fingerprint[], activeVenueId: string | null): string[] => {
    if (!activeVenueId || !fingerprints) return [];
    const activeFp = fingerprints.filter(fp => fp.venueId === activeVenueId);
    return Array.from(new Set(activeFp.map(fp => fp.label)));
};

// CHANGED: Added stepMultiplier parameter (defaults to 1.0)
export const calculateRoute = (
    start: string,
    end: string,
    currentHeading: number,
    fingerprints: Fingerprint[],
    edges: Edge[],
    activeVenueId: string | null,
    stepMultiplier: number = 1.0
): RouteResult => {
    if (!activeVenueId) return { route: [], totalSteps: 0, instructions: [], error: "No active venue." };

    const graphNodes: Record<string, GraphNode> = {};
    fingerprints.filter(f => f.venueId === activeVenueId).forEach(f => {
        const safeLabel = f.label.toLowerCase().replace(/\s+/g, '');
        graphNodes[safeLabel] = { x: f.x, y: f.y };
    });

    const graphEdges: Record<string, Record<string, EdgeData>> = {};
    edges.filter(e => e.venueId === activeVenueId).forEach(e => {
        const safeFrom = e.fromNodeLabel.toLowerCase().replace(/\s+/g, '');
        const safeTo = e.toNodeLabel.toLowerCase().replace(/\s+/g, '');

        if (!graphEdges[safeFrom]) graphEdges[safeFrom] = {};
        graphEdges[safeFrom][safeTo] = { cost: e.cost, heading: e.heading };
    });

    if (!graphNodes[start] || !graphNodes[end]) {
        return { route: [], totalSteps: 0, instructions: [], error: "Invalid start or end location." };
    }
    if (start === end) {
        return { route: [start], totalSteps: 0, instructions: ["You are already at your destination."] };
    }

    const calculateHeuristic = (node1: string, node2: string): number => {
        const n1 = graphNodes[node1];
        const n2 = graphNodes[node2];
        if (!n1 || !n2) return Infinity;
        return Math.sqrt(Math.pow(n1.x - n2.x, 2) + Math.pow(n1.y - n2.y, 2));
    };

    let openSet: { node: string; fScore: number }[] = [{ node: start, fScore: 0 }];
    const cameFrom: Record<string, string> = {};
    const gScore: Record<string, number> = {};
    for (const node in graphNodes) gScore[node] = Infinity;
    gScore[start] = 0;

    while (openSet.length > 0) {
        openSet.sort((a, b) => a.fScore - b.fScore);
        const current = openSet.shift()!.node;

        if (current === end) {
            const path: string[] = [];
            let currNode = current;

            while (cameFrom[currNode]) {
                path.push(currNode);
                currNode = cameFrom[currNode];
            }
            path.push(start);
            path.reverse();

            const instructions: string[] = [];
            let totalSteps = 0;
            let simulatedHeading = currentHeading;

            for (let i = 0; i < path.length - 1; i++) {
                const nodeA = path[i];
                const nodeB = path[i + 1];
                const edge = graphEdges[nodeA][nodeB];

                // PASS MULTIPLIER TO INSTRUCTION GENERATOR
                instructions.push(generateTurnInstruction(simulatedHeading, edge.heading, edge.cost, nodeB, stepMultiplier));

                // Track total raw map steps for the UI logic
                totalSteps += edge.cost;
                simulatedHeading = edge.heading;
            }

            return { route: path, totalSteps, instructions };
        }

        const neighbors = graphEdges[current] || {};
        for (const neighbor in neighbors) {
            const tentativeGScore = gScore[current] + neighbors[neighbor].cost;
            if (tentativeGScore < gScore[neighbor]) {
                cameFrom[neighbor] = current;
                gScore[neighbor] = tentativeGScore;
                const fScore = tentativeGScore + calculateHeuristic(neighbor, end);
                if (!openSet.find(i => i.node === neighbor)) {
                    openSet.push({ node: neighbor, fScore });
                }
            }
        }
    }

    return { route: [], totalSteps: 0, instructions: [], error: "No safe path found." };
};