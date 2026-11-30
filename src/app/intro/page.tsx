// Plays the opening every time, then opens the site. Handy for recording the demo.
import { Intro } from "@/components/Intro";

export default function IntroPage() {
  return (
    <div className="h-[100dvh] bg-[#07090C]">
      <Intro always then="/" />
    </div>
  );
}
