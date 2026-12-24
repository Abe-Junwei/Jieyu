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

// Opt-in for the project’s ordinary matching dialogs at 100%. Do not apply
// this profile to operation history, drawers or arbitrary public Modal masters.
// The function is serialized into the Pixso runtime, so keep its rules local.
export function inspectMatchedRoles(card) {
  const [header, body, , footer] = card.children;
  const errors = [];
  const title = header.children[0];
  if (header.children.length !== 1 || title?.type !== 'TEXT') return ['expected one title'];
  const create = title.characters === '新建项目';
  const inset = 24;
  const checkInsets = (node, top, bottom) => {
    if (
      node.paddingLeft !== inset ||
      node.paddingRight !== inset ||
      node.paddingTop !== top ||
      node.paddingBottom !== bottom
    )
      errors.push(node.name + ' padding');
  };
  checkInsets(header, 16, 0);
  checkInsets(body, 16, 12);
  checkInsets(footer, create ? 16 : 12, create ? 24 : 12);
  const lastAction = footer.children[footer.children.length - 1];
  if (
    title.x !== inset ||
    body.children.some((n) => n.x !== inset || n.x + n.width > body.width - inset + 0.5) ||
    !lastAction ||
    Math.abs(lastAction.x + lastAction.width - (footer.width - inset)) > 0.5
  )
    errors.push('content must align to the 24 px horizontal insets');
  if (body.itemSpacing !== (create ? 16 : 12)) errors.push('body spacing');
  if (
    !body.children.length ||
    body.y + body.children[0].y - (header.y + title.y + title.height) !== 16
  )
    errors.push('visible title to content gap');
  const styles = {
    '4:93': [16, 24, 'SemiBold'],
    '4:95': [14, 22, 'Regular'],
    '4:97': [13, 20, 'Regular'],
    '11:29130': [12, 18, 'Regular'],
    '11:29128': [13, 20, 'SemiBold'],
    '434:173560': [14, 22, 'SemiBold'],
  };
  function checkText(n, allowed) {
    const [size, line, weight] = styles[n.textStyleId] ?? [];
    if (
      !allowed.includes(n.textStyleId) ||
      n.fontSize !== size ||
      n.fontName?.style !== weight ||
      n.lineHeight?.unit !== 'PIXELS' ||
      n.lineHeight.value !== line ||
      n.height < line
    )
      errors.push(n.id + ' expected text style ' + allowed.join(' or '));
    if (
      !n.characters.trim() ||
      !n.fills.some((p) => p.visible !== false && p.opacity > 0 && p.boundVariables?.color?.id)
    )
      errors.push(n.id + ' missing visible bound text');
  }
  // Public masters are checked by ID, not by the names of the instances.
  const buttonIds = ['11:29133', '11:29159', '11:29211'];
  const inputIds = ['11:29516', '11:29520', '11:29522'];
  function hasText(n) {
    return n.type === 'TEXT' || n.children?.some(hasText);
  }
  function visit(n, parent, role) {
    if (!n.visible || n.opacity !== 1) errors.push(n.id + ' hidden layer');
    if (
      n.x < -0.5 ||
      n.y < -0.5 ||
      n.x + n.width > parent.width + 0.5 ||
      n.y + n.height > parent.height + 0.5
    )
      errors.push(n.id + ' overflow');
    if (n.type === 'TEXT') {
      checkText(n, role);
      return;
    }
    if (n.type === 'INSTANCE') {
      const id = n.mainComponent?.id;
      const button = buttonIds.includes(id);
      const input = inputIds.includes(id);
      const labels = n.children.filter((c) => c.type === 'TEXT');
      // Ignore decorative icons (e.g. FolderOpen 183:17877), but reject
      // wrapper instances that hide a nested Button or Input.
      if (parent !== footer && !button && !input && !hasText(n)) return;
      if (
        (!button && !input) ||
        (parent === footer && !button) ||
        n.height !== 32 ||
        labels.length !== 1
      )
        errors.push(n.id + ' expected public control');
      // An Input may also contain a focus ring extending beyond its bounds.
      const style = input ? '4:95' : create && parent === footer ? '434:173560' : '11:29128';
      for (const label of labels) visit(label, n, [style]);
      return;
    }
    if (parent === footer || /Button|Input/.test(n.name)) errors.push(n.id + ' detached control');
    if (parent === body && n.layoutMode === 'VERTICAL' && n.itemSpacing !== 8)
      errors.push(n.id + ' field spacing');
    for (const child of n.children ?? []) visit(child, n, role);
  }
  visit(title, header, ['4:93']);
  for (const child of body.children) visit(child, body, ['4:95', '4:97', '11:29130']);
  for (const child of footer.children) visit(child, footer, []);
  return errors;
}

// Pass the expected window IDs, never discover the sample by looking for existing dividers.
export function panelReadbackScript(windowIds, token = '4:16', { matched = false } = {}) {
  if (
    !Array.isArray(windowIds) ||
    !windowIds.length ||
    new Set(windowIds).size !== windowIds.length ||
    windowIds.some((id) => !/^\d+:\d+$/.test(id))
  )
    throw Error('expected distinct window IDs');
  return `const inspect = ${inspectPanel.toString()};
    const roles = ${matched ? inspectMatchedRoles.toString() : 'null'};
    return ${JSON.stringify(windowIds)}.map(id=>{
      const f=pixso.getNodeById(id);
      const cards=f?.children.filter(n=>n.name.startsWith('ModalPanel'))??[];
      if(cards.length!==1)return {id,errors:['missing or duplicate panel']};
      const c=cards[0], rule=c.children.find(n=>n.name==='分隔线');
      const errors=inspect(c,${JSON.stringify(token)});
      if(roles){
        if(!f.visible || f.opacity !== 1) errors.push('hidden window');
        if(c.x<0 || c.y<0 || c.x+c.width>f.width || c.y+c.height>f.height)
          errors.push('panel outside window');
        if(!errors.includes('expected header/body/分隔线/footer')) errors.push(...roles(c));
      }
      return {id,card:c.id,errors,
        rule:rule?[c.x+rule.x,c.y+rule.y,rule.width]:null};
    });`;
}

// Only for the shared library at 100%. Instance overrides are checked separately.
export function inspectControlSet(set, menu) {
  const errors = [];
  const pending = new Set();
  const sizes = menu ? [''] : ['size=default, ', 'size=compact, '];
  const variants = menu
    ? ['default', 'danger']
    : ['primary', 'secondary', 'ghost', 'danger', 'subtle', 'danger-subtle'];
  const states = ['default', 'hover', 'focus', 'disabled', ...(menu ? [] : ['active', 'busy'])];
  for (const variant of variants)
    for (const size of sizes)
      for (const state of states)
        pending.add((menu ? 'kind=' : 'variant=') + variant + ', ' + size + 'state=' + state);
  for (const node of set.children) {
    if (!pending.delete(node.name)) errors.push(node.id + ' unexpected or duplicate variant');
    const compact = node.name.includes('size=compact');
    const height = compact ? 28 : 32;
    const inset = compact || menu ? 8 : 12;
    const label = node.children.find((t) => t.name === 'label');
    if (
      node.height !== height ||
      node.paddingLeft !== inset ||
      node.paddingRight !== inset ||
      label?.textStyleId !== (menu ? '4:95' : '11:29128') ||
      label.y + label.height / 2 !== height / 2
    )
      errors.push(node.id + ' control size, inset or text alignment');
    if (!node.name.endsWith('state=focus')) continue;
    const ring = menu ? node : node.children.find((t) => t.name === '焦点环');
    if (
      !ring?.visible ||
      ring.strokeWeight !== 1.5 ||
      ring.strokeAlign !== (menu ? 'INSIDE' : 'OUTSIDE') ||
      ring.strokes[0]?.boundVariables?.color?.id !== '4:19' ||
      (!menu &&
        (ring.layoutPositioning !== 'ABSOLUTE' ||
          ring.x !== -2 ||
          ring.y !== -2 ||
          ring.width !== node.width + 4 ||
          ring.height !== height + 4))
    )
      errors.push(node.id + ' focus ring');
  }
  return errors.concat([...pending].map((name) => 'missing ' + name));
}

export function systemReadbackScript() {
  return `const inspect = ${inspectPanel.toString()};
    const controls = ${inspectControlSet.toString()};
    const card = pixso.getNodeById('11:29920');
    const menu = pixso.getNodeById('11:29840');
    const errors = inspect(card, '4:16');
    const [header,body,,footer] = card.children;
    if (card.paddingTop || card.paddingBottom ||
        [header,body,footer].some(n=>n.paddingLeft!==24 || n.paddingRight!==24) ||
        header.children[0]?.textStyleId!=='4:93' || footer.children.some(n=>n.height!==32))
      errors.push('modal insets, title or action height');
    for (const n of [card,menu]) {
      if ([n.topLeftRadius,n.topRightRadius,n.bottomLeftRadius,n.bottomRightRadius].some(r=>r!==8) ||
          n.effectStyleId!==(n===card?'11:10':'11:6')) errors.push(n.id + ' radius or light effect');
    }
    return errors.concat(controls(pixso.getNodeById('11:29237'),false),
                         controls(pixso.getNodeById('11:29837'),true));`;
}

// Output only a read-only script. Canvas access is provided separately by Pixso.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--system') {
    console.log(systemReadbackScript());
  } else {
    const matched = process.argv[2] === '--matched';
    console.log(panelReadbackScript(process.argv.slice(matched ? 3 : 2), '4:16', { matched }));
  }
}
