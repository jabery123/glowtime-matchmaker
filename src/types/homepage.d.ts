declare module "@/components/site/SiteHeader" {
  const SiteHeader: import("react").ComponentType;
  export default SiteHeader;
}
declare module "@/components/site/SiteFooter" {
  const SiteFooter: import("react").ComponentType;
  export default SiteFooter;
}
declare module "@/components/home/Hero" {
  const Hero: import("react").ComponentType<{
    cities: string[];
    services: { slug: string; name: string }[];
    onSearch: (next: { city: string; service: string }) => void;
  }>;
  export default Hero;
}
declare module "@/components/home/ValueStrip" {
  const ValueStrip: import("react").ComponentType;
  export default ValueStrip;
}
declare module "@/components/home/FeaturedSalons" {
  const FeaturedSalons: import("react").ComponentType<{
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
  const Advantages: import("react").ComponentType;
  export default Advantages;
}
declare module "@/components/home/ForSalons" {
  const ForSalons: import("react").ComponentType;
  export default ForSalons;
}
declare module "@/components/home/FinalCta" {
  const FinalCta: import("react").ComponentType;
  export default FinalCta;
}

declare module "@/components/site/SalonCard" {
  const SalonCard: import("react").ComponentType<{
    salon: {
      slug: string;
      name: string;
      city: string | null;
      area: string;
      tagline: string;
      image?: string;
      services?: string[];
      price_from?: number;
      specialists_count?: number;
      featured?: boolean;
    };
    serviceNames?: string[];
    vip?: boolean;
  }>;
  export default SalonCard;
}
