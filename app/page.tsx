import ClientOnly from "@/components/ClientOnly";
import LandingHero from "@/components/LandingHero";

export default function LandingPage() {
  return (
    <ClientOnly>
      <LandingHero />
    </ClientOnly>
  );
}
