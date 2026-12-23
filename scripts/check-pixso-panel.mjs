import { fileURLToPath } from 'node:url';

// Pure readback. Keep the function self-contained for Pixso eval_script and local regression tests.
export function inspectPanel(card, token) {
  const errors = [];
  const parts = card.children;
  if (parts.map((n) => n.name).join('/') !== 'header/body/分隔线/footer')
    return ['expected header/body/分隔线/footer'];
  const [header, body, line, footer] = parts;
  const visible = (n) => n.visible === true && n.opacity === 1;
  if (![card, ...parts].every(visible)) errors.push('hidden or translucent layer');
  if (
    card.layoutMode !== 'VERTICAL' ||
    card.primaryAxisSizingMode !== 'AUTO' ||
    body.layoutMode !== 'VERTICAL' ||
    body.primaryAxisSizingMode !== 'AUTO'
  )
    errors.push('shell and body must hug content');
  if (body.paddingTop + header.paddingBottom + body.y - header.y - header.height !== 16)
    errors.push('title to body gap');
  if (
    footer.layoutMode !== 'HORIZONTAL' ||
    footer.counterAxisSizingMode !== 'AUTO' ||
    footer.primaryAxisAlignItems !== 'MAX' ||
    footer.itemSpacing !== 8 ||
    footer.layoutGrow !== 0 ||
    !footer.children.some((n) => n.visible)
  )
    errors.push('footer alignment, spacing or missing actions');
  if (
    line.type !== 'RECTANGLE' ||
    line.height !== 1 ||
    line.x !== 0 ||
    line.width !== card.width ||
    line.layoutAlign !== 'STRETCH' ||
    line.y !== body.y + body.height ||
    footer.y !== line.y + 1 ||
    line.layoutPositioning === 'ABSOLUTE' ||
    line.layoutGrow !== 0
  )
    errors.push('divider geometry');
  const paints = line.fills.filter((p) => p.visible !== false);
  if (
    paints.length !== 1 ||
    paints[0].type !== 'SOLID' ||
    paints[0].opacity !== 1 ||
    paints[0].boundVariables?.color?.id !== token
  )
    errors.push('divider paint');
  if (
    [line, footer, body].some(
      (n) => n.strokes.some((p) => p.visible !== false && p.opacity > 0) && n.strokeWeight > 0,
    )
  )
    errors.push('extra stroke');
  return errors;
}

// Pass the expected window IDs, never discover the sample by looking for existing dividers.
export function panelReadbackScript(windowIds, token = '4:16') {
  if (
    !Array.isArray(windowIds) ||
    !windowIds.length ||
    new Set(windowIds).size !== windowIds.length ||
    windowIds.some((id) => !/^\d+:\d+$/.test(id))
  )
    throw Error('expected distinct window IDs');
  return `const inspect = ${inspectPanel.toString()};
    return ${JSON.stringify(windowIds)}.map(id=>{
      const f=pixso.getNodeById(id);
      const cards=f?.children.filter(n=>n.name.startsWith('ModalPanel'))??[];
      if(cards.length!==1)return {id,errors:['missing or duplicate panel']};
      const c=cards[0], rule=c.children.find(n=>n.name==='分隔线');
      return {id,card:c.id,errors:inspect(c,${JSON.stringify(token)}),
        rule:rule?[c.x+rule.x,c.y+rule.y,rule.width]:null};
    });`;
}

// Output only a read-only script. Canvas access is provided separately by Pixso.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(panelReadbackScript(process.argv.slice(2)));
}
