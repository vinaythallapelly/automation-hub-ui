import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BuilderNode, BuilderPayloadNode, RuleDefinition } from '../../api/createPromotionApi';

const inputCls = 'mt-1 w-full border rounded-lg px-2 py-1.5 text-sm font-mono';

let uidSeq = 0;
const nextUid = () => `rb-${++uidSeq}`;

/** New node with HAC default values pre-filled (e.g. operator / strategy). */
export function newBuilderNode(def: RuleDefinition): BuilderNode {
    const params: Record<string, string> = {};
    (def.params || []).forEach(p => {
        if (p.defaultValue) params[p.id] = p.defaultValue;
    });
    return { uid: nextUid(), definitionId: def.id, params, children: [] };
}

/** Strips client-only fields before sending to the BE. */
export function toBuilderPayload(nodes: BuilderNode[]): BuilderPayloadNode[] {
    return nodes.map(n => ({
        definitionId: n.definitionId,
        params: { ...n.params },
        children: toBuilderPayload(n.children)
    }));
}

/** Input format hint from the Hybris parameter type. */
function formatHint(type: string): string {
    if (type.includes('ItemType(Currency)')) return 'amount in SGD';
    if (type.startsWith('Map(java.lang.String,java.lang.Integer)')) return 'containerId=qty, e.g. A=1,B=1';
    if (type.startsWith('Map(')) return 'key=value pairs';
    if (type.startsWith('List(ItemType(')) return 'comma-separated codes';
    if (type.startsWith('ItemType(')) return 'code';
    if (type === 'java.math.BigDecimal') return 'number';
    if (type === 'java.lang.Integer') return 'whole number';
    if (type === 'java.lang.Boolean') return 'true / false';
    if (type.startsWith('Enum(')) return 'enum value';
    return 'text';
}

type AddPickerProps = {
    label: string;
    definitions: RuleDefinition[];
    onAdd: (def: RuleDefinition) => void;
};

const AddPicker: React.FC<AddPickerProps> = ({ label, definitions, onAdd }) => {
    const [pick, setPick] = useState('');
    return (
        <div className="flex gap-2 items-end">
            <label className="block text-xs font-semibold flex-1">{label}
                <select className={inputCls} value={pick} onChange={e => setPick(e.target.value)}>
                    <option value="">Select…</option>
                    {definitions.map(d => (
                        <option key={d.id} value={d.id}>{d.name ? `${d.name} (${d.id})` : d.id}</option>
                    ))}
                </select>
            </label>
            <button type="button" disabled={!pick}
                onClick={() => {
                    const def = definitions.find(d => d.id === pick);
                    if (def) {
                        onAdd(def);
                        setPick('');
                    }
                }}
                className="inline-flex items-center gap-1 border text-xs font-semibold px-2 py-1.5 rounded-lg disabled:opacity-50 whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" /> Add
            </button>
        </div>
    );
};

type RuleNodeListProps = {
    nodes: BuilderNode[];
    /** Definitions selectable at this level. */
    definitions: RuleDefinition[];
    /** Definitions selectable inside a container (allowsChildren). Empty = no nesting. */
    childDefinitions: RuleDefinition[];
    onChange: (nodes: BuilderNode[]) => void;
    addLabel: string;
    depth?: number;
};

const RuleNodeList: React.FC<RuleNodeListProps> = ({
    nodes, definitions, childDefinitions, onChange, addLabel, depth = 0
}) => (
    <div className="space-y-2">
        {nodes.map((node, idx) => {
            const def = definitions.find(d => d.id === node.definitionId)
                || childDefinitions.find(d => d.id === node.definitionId);
            const params = def?.params || [];
            const setParam = (pid: string, value: string) =>
                onChange(nodes.map(n => (n.uid === node.uid ? { ...n, params: { ...n.params, [pid]: value } } : n)));
            const setChildren = (children: BuilderNode[]) =>
                onChange(nodes.map(n => (n.uid === node.uid ? { ...n, children } : n)));
            const remove = () => onChange(nodes.filter(n => n.uid !== node.uid));
            const canNest = !!def?.allowsChildren && childDefinitions.length > 0;
            return (
                <div key={node.uid} className="border rounded-lg p-3 space-y-2 bg-background">
                    <div className="flex items-center justify-between gap-2">
                        <div className="text-xs">
                            <span className="font-semibold">{idx + 1}. {def?.name || node.definitionId}</span>{' '}
                            <span className="font-mono text-muted-foreground">{node.definitionId}</span>
                        </div>
                        <button type="button" onClick={remove} aria-label="Remove"
                            className="text-red-700 border rounded-lg p-1">
                            <Trash2 className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    {params.length === 0 && <p className="text-[11px] text-muted-foreground">No parameters</p>}
                    {params.length > 0 && (
                        <div className="grid sm:grid-cols-2 gap-2">
                            {params.map(p => (
                                <label key={p.id} className="block text-xs font-semibold">
                                    {p.name || p.id}{p.required ? ' *' : ''}{' '}
                                    <span className="font-normal text-[10px] text-muted-foreground">({formatHint(p.type)})</span>
                                    <input className={inputCls} value={node.params[p.id] ?? ''}
                                        placeholder={p.defaultValue || ''}
                                        onChange={e => setParam(p.id, e.target.value)} />
                                </label>
                            ))}
                        </div>
                    )}
                    {canNest && (
                        <div className="space-y-2 pl-3 border-l-2">
                            <p className="text-[11px] font-semibold text-muted-foreground">Nested conditions (inside {def?.name || node.definitionId})</p>
                            <RuleNodeList
                                nodes={node.children}
                                definitions={childDefinitions}
                                childDefinitions={childDefinitions}
                                onChange={setChildren}
                                addLabel="Add nested condition"
                                depth={depth + 1}
                            />
                        </div>
                    )}
                </div>
            );
        })}
        <AddPicker
            label={addLabel}
            definitions={definitions}
            onAdd={d => onChange([...nodes, newBuilderNode(d)])}
        />
    </div>
);

export const RuleBuilder: React.FC<RuleNodeListProps> = props => <RuleNodeList {...props} />;
