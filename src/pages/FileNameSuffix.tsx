export function FileNameSuffix({ extension, id }: { extension: string; id: string }) {
  return (
    <span
      id={id}
      ref={(node) => {
        if (!node) return;
        const update = () =>
          node.parentElement?.style.setProperty('--suffix-width', node.offsetWidth + 'px');
        update();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(update);
        observer.observe(node);
        return () => observer.disconnect();
      }}
      dir="ltr"
    >
      {extension}
    </span>
  );
}
