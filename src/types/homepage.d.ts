import type { ComponentType } from "react";

declare module "@/components/site/SiteHeader" {
  const SiteHeader: ComponentType;
  export default SiteHeader;
}
declare module "@/components/site/SiteFooter" {
  const SiteFooter: ComponentType;
  export default SiteFooter;
}
declare module "@/components/home/Hero" {
  const Hero: ComponentType<{
    cities: string[];
    services: { slug: string; name: string }[];
    onSearch: (next: { city: string; service: string }) => void;
  }>;
  export default Hero;
}
declare module "@/components/home/ValueStrip" {
  const ValueStrip: ComponentType;
  export default ValueStrip;
}
declare module "@/components/home/FeaturedSalons" {
  const FeaturedSalons: ComponentType<{
    salons: Array<{
      slug: string;
      name: string;
      city: string;
      area: string;
      tagline: string;
      image: string;
      services: string[];
      price_from: number;
      specialists_count: number;
      featured: boolean;
    }>;
    services: { slug: string; name: string }[];
  }>;
  export default FeaturedSalons;
}
declare module "@/components/home/Advantages" {
  const Advantages: ComponentType;
  export default Advantages;
}
declare module "@/components/home/ForSalons" {
  const ForSalons: ComponentType;
  export default ForSalons;
}
declare module "@/components/home/FinalCta" {
  const FinalCta: ComponentType;
  export default FinalCta;
}
