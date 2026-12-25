import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level safety net so unexpected WebGL/chunk/render errors never leave
 * mobile players staring at a blank screen.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught render error:', error, info.componentStack);
  }

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center p-6 bg-[#EDE5D6] dark:bg-[#16120E] text-[#2D2620] dark:text-[#F2E9DC]">
          <div className="w-full max-w-sm rounded-3xl p-6 text-center bg-[#FAF8F5] dark:bg-[#241E18] border border-[#E2DDD3] dark:border-[#3B3026] shadow-xl">
            <h1 className="font-serif text-2xl font-bold mb-2">Что-то пошло не так</h1>
            <p className="text-sm text-[#57534E] dark:text-[#B5A89B] mb-5 leading-relaxed">
              Ваш прогресс сохранён. Пожалуйста, перезагрузите страницу атласа.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#4A6B53] hover:bg-[#3A5742] text-white font-semibold text-sm transition-colors active:scale-95 cursor-pointer"
            >
              Перезагрузить CrossWorld
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
