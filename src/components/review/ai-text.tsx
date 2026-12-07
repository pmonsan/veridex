/** Renders agent markdown (bold section headers, italic footers) compactly. */
export function AiText({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-[12.5px] leading-relaxed text-foreground">
      {text.split("\n").map((line, index) => {
        if (!line.trim()) return <div key={index} className="h-1" />;
        const bold = line.match(/^\*\*(.+)\*\*$/);
        if (bold) {
          return (
            <div key={index} className="label-caps pt-1.5">
              {bold[1]}
            </div>
          );
        }
        if (line.startsWith("_")) {
          return (
            <p key={index} className="text-[11.5px] italic text-muted-foreground">
              {line.replace(/_/g, "")}
            </p>
          );
        }
        return (
          <p key={index} className="text-muted-foreground">
            {line.replace(/\*\*/g, "")}
          </p>
        );
      })}
    </div>
  );
}
