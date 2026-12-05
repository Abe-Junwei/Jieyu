import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const Presentation = createContext<((host: HTMLElement) => () => void) | null>(null);

/** One queue and one viewport position. A modal host only keeps stacking and keyboard ownership. */
export function ToastPresentation({
  children,
  feedback,
}: {
  children: ReactNode;
  feedback: ReactNode;
}) {
  const [hosts, setHosts] = useState<HTMLElement[]>([]);
  const register = useCallback((host: HTMLElement) => {
    setHosts((previous) => [...previous, host]);
    return () => setHosts((previous) => previous.filter((item) => item !== host));
  }, []);
  const host = hosts.at(-1);
  return (
    <Presentation.Provider value={register}>
      {children}
      {host ? createPortal(feedback, host) : feedback}
    </Presentation.Provider>
  );
}

export function ModalToastHost() {
  const register = useContext(Presentation);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (register && ref.current) return register(ref.current);
    return undefined;
  }, [register]);
  return register ? <div className="modal-toast-host" ref={ref} /> : null;
}
