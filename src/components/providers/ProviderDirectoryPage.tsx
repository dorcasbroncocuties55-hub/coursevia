import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import {
  DIRECTORY_COUNTRIES,
  detectLocation,
  filterProviders,
  getCountryOption,
  getRoleCopy,
  loadProviders,
  ProviderRole,
  countryNameFromSlug,
  countryToSlug,
} from "@/lib/providerDirectory";
import { getServiceModeLabel } from "@/lib/providerModes";
import { ChevronRight, LocateFixed, MapPin, MessageCircle, Search, ShieldCheck, ArrowRight, X, RotateCcw, Video, Users } from "lucide-react";

const normalizeText = (v?: string | null) =>
  (v || "").toLowerCase().trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
const cityToSlug = (v?: string | null) => normalizeText(v).replace(/\s+/g, "-");
const cityNameFromSlug = (v?: string) =>
  (v || "").split("-").filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
const asTagList = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter(Boolean).map(String).slice(0, 5);
  if (typeof v === "string") return v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);
  return [];
};

// Nominatim location autocomplete (OpenStreetMap, no API key needed)
type NominatimResult = { display_name: string; address: { city?: string; town?: string; village?: string; county?: string; country?: string; country_code?: string } };

const useLocationAutocomplete = (query: string, country: string) => {
  const [suggestions, setSuggestions] = useState<{ label: string; city: string; country: string }[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (query.length < 2) { setSuggestions([]); return; }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const countryCode = country ? DIRECTORY_COUNTRIES.find(c => c.name === country)?.code?.toLowerCase() : "";
        const params = new URLSearchParams({
          q: query,
          format: "json",
          addressdetails: "1",
          limit: "6",
          featuretype: "city",
          ...(countryCode ? { countrycodes: countryCode } : {}),
        });
        const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
          headers: { "Accept-Language": "en", "User-Agent": "Coursevia/1.0" },
        });
        const data: NominatimResult[] = await res.json();
        const seen = new Set<string>();
        const results = data
          .map((r) => {
            const city = r.address.city || r.address.town || r.address.village || r.address.county || "";
            const countryName = r.address.country || "";
            const label = [city, countryName].filter(Boolean).join(", ");
            return { label, city, country: countryName };
          })
          .filter((r) => {
            if (!r.city || seen.has(r.label)) return false;
            seen.add(r.label);
            return true;
          });
        setSuggestions(results);
      } catch { setSuggestions([]); }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, country]);

  return { suggestions, clear: () => setSuggestions([]) };
};

const FAQ_ITEMS = (label: string) => [
  { q: `How do I choose the right ${label.toLowerCase()}?`, a: `Review the profile summary, service focus, languages, and delivery options. Open the full profile to compare approach, areas of expertise, and booking options before reaching out.` },
  { q: `Can I book online and in person?`, a: `Yes. Providers who offer both will show the correct service delivery options on their profile and during booking.` },
  { q: `Why should I use this directory?`, a: `All profiles are structured consistently so you can compare providers side by side before booking.` },
  { q: `How do I know a provider is verified?`, a: `Verified providers have completed identity verification. Look for the verified badge on their profile card.` },
  { q: `What if no providers are listed in my city?`, a: `Try searching by country or use the nearby feature. Many providers offer online sessions and can work with clients anywhere.` },
  { q: `How do I book a session?`, a: `Open a provider profile, choose a service, pick a date and time, then complete the booking flow.` },
  { q: `Is there a subscription required to search?`, a: `No. Search and browsing are free. You only need an account to book a session.` },
  { q: `What types of sessions are available?`, a: `Providers offer online video sessions, in-person appointments, or both depending on their settings.` },
];

type Props = { role: ProviderRole };

const ProviderDirectoryPage = ({ role }: Props) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { country, city } = useParams();
  const roleCopy = useMemo(() => getRoleCopy(role), [role]);

  const isTherapist = role === "therapist";
  const singularWord = isTherapist ? "Therapist" : "Coach";
  const pluralWord = isTherapist ? "Therapists" : "Coaches";
  const illustration = isTherapist ? "/therapist-directory-hero.png" : "/coach-directory-hero.png";

  const routeCountry = countryNameFromSlug(country);
  const routeCity = cityNameFromSlug(city);
  const querySearch = searchParams.get("q") || "";
  const nearbyLabel = searchParams.get("nearby") === "1";
  const nearbyCountry = searchParams.get("country") || "";
  const pageCountry = routeCountry || nearbyCountry;
  const pageCity = routeCity;
  const isResultsPage = Boolean(country || city || querySearch || nearbyLabel);

  const [providers, setProviders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [searchInput, setSearchInput] = useState(pageCity || querySearch || "");
  const [selectedCountry, setSelectedCountry] = useState(pageCountry);
  const [searchMode, setSearchMode] = useState<"location" | "provider">("location");
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [serviceModeFilter, setServiceModeFilter] = useState<"all" | "online" | "in_person">("all");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [visibleResults, setVisibleResults] = useState(6);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [advancedMeeting, setAdvancedMeeting] = useState<"all" | "online" | "in_person">("all");
  const [advancedServices, setAdvancedServices] = useState<string[]>([]);
  const [advancedSpecialties, setAdvancedSpecialties] = useState<string[]>([]);
  const [advancedLanguages, setAdvancedLanguages] = useState<string[]>([]);
  const [advancedIdentities, setAdvancedIdentities] = useState<string[]>([]);
  const [advancedWorksWith, setAdvancedWorksWith] = useState<string[]>([]);
  const [locationDetectionHandled, setLocationDetectionHandled] = useState(false);
  const [appliedMeeting, setAppliedMeeting] = useState<"all" | "online" | "in_person">("all");
  const [appliedServices, setAppliedServices] = useState<string[]>([]);
  const [appliedSpecialties, setAppliedSpecialties] = useState<string[]>([]);
  const [appliedLanguages, setAppliedLanguages] = useState<string[]>([]);
  const [appliedProfession, setAppliedProfession] = useState("");
  const [appliedIdentities, setAppliedIdentities] = useState<string[]>([]);
  const [appliedWorksWith, setAppliedWorksWith] = useState<string[]>([]);
  const { suggestions, clear: clearSuggestions } = useLocationAutocomplete(searchInput, selectedCountry);

  useEffect(() => {
    loadProviders(role).then((r) => { setProviders(r.data || []); setError(r.error || ""); setLoading(false); });
  }, [role]);

  useEffect(() => {
    setSelectedCountry(pageCountry);
    setLocationDetectionHandled(true);
    setSearchInput(pageCity || querySearch || "");
  }, [pageCountry, pageCity, querySearch]);

  useEffect(() => {
    setVisibleResults(6);
  }, [pageCountry, pageCity, querySearch, serviceModeFilter, appliedProfession, appliedServices, appliedSpecialties, appliedLanguages, appliedMeeting, appliedIdentities, appliedWorksWith]);

  useEffect(() => {
    if (!showAdvancedSearch) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowAdvancedSearch(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [showAdvancedSearch]);

  useEffect(() => {
    if (locationDetectionHandled || searchMode !== "location" || searchInput || pageCountry || pageCity || querySearch) return;

    setLocationDetectionHandled(true);
    let cancelled = false;
    detectLocation().then((result) => {
      if (cancelled) return;
      if (result.inferredCountry && result.inferredCity) {
        setSearchInput(`${result.inferredCountry}, ${result.inferredCity}`);
        setShowSuggestions(true);
      } else if (result.inferredCountry) {
        setSearchInput(result.inferredCountry);
        setShowSuggestions(true);
      } else if (result.inferredCity) {
        setSearchInput(result.inferredCity);
        setShowSuggestions(true);
      }
    });

    return () => { cancelled = true; };
  }, [locationDetectionHandled, searchMode, searchInput, pageCountry, pageCity, querySearch]);

  const countryScopedProviders = useMemo(() =>
    pageCountry ? filterProviders(providers, { selectedCountry: pageCountry }) : providers,
    [providers, pageCountry]);

  const cityOptions = useMemo(() => {
    const map = new Map<string, string>();
    countryScopedProviders.forEach((p) => { if (p.city) map.set(cityToSlug(p.city), String(p.city).trim()); });
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [countryScopedProviders]);

  const countryStats = useMemo(() => {
    const counts = new Map<string, number>();
    providers.forEach((provider) => {
      const countryName = String(provider.country || "").trim();
      const countryCode = String(provider.country_code || "").trim();
      const match = DIRECTORY_COUNTRIES.find((option) =>
        normalizeText(option.name) === normalizeText(countryName) ||
        normalizeText(option.code) === normalizeText(countryCode)
      );
      if (match) counts.set(match.name, (counts.get(match.name) || 0) + 1);
    });

    return DIRECTORY_COUNTRIES
      .filter((option) => counts.has(option.name))
      .map((option) => ({ ...option, count: counts.get(option.name) || 0 }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [providers]);

  const cityStats = useMemo(() => {
    const counts = new Map<string, { name: string; country: string; count: number }>();
    providers.forEach((provider) => {
      const cityName = String(provider.city || "").trim();
      if (!cityName) return;
      const countryName = String(provider.country || "").trim();
      const countryCode = String(provider.country_code || "").trim();
      const countryMatch = DIRECTORY_COUNTRIES.find((option) =>
        normalizeText(option.name) === normalizeText(countryName) ||
        normalizeText(option.code) === normalizeText(countryCode)
      );
      const resolvedCountry = countryMatch?.name || countryName;
      if (!resolvedCountry) return;
      const key = `${normalizeText(resolvedCountry)}|${normalizeText(cityName)}`;
      const current = counts.get(key);
      counts.set(key, {
        name: current?.name || cityName,
        country: resolvedCountry,
        count: (current?.count || 0) + 1,
      });
    });

    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [providers]);

  const providerOptions = useMemo(() => {
    const countFieldValues = (field: string) => {
      const counts = new Map<string, number>();
      providers.forEach((provider) => {
        const raw = provider[field];
        const values = Array.isArray(raw)
          ? raw
          : typeof raw === "string"
            ? raw.split(/[,;]/)
            : [];
        values.forEach((value) => {
          const label = String(value).trim();
          if (label) counts.set(label, (counts.get(label) || 0) + 1);
        });
      });
      return Array.from(counts.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    };

    const countValues = (field: "skills" | "languages") => {
      const counts = new Map<string, number>();
      providers.forEach((provider) => {
        const values = Array.isArray(provider[field])
          ? provider[field]
          : typeof provider[field] === "string"
            ? provider[field].split(/[,;]/)
            : [];
        values.forEach((value) => {
          const label = String(value).trim();
          if (label) counts.set(label, (counts.get(label) || 0) + 1);
        });
      });
      return Array.from(counts.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    };

    const countProviderValues = (field: "services_offered" | "works_with" | "gender" | "identity" | "pronouns") => {
      const counts = new Map<string, number>();
      providers.forEach((provider) => {
        const raw = provider[field];
        const values = Array.isArray(raw)
          ? raw
          : typeof raw === "string"
            ? raw.split(/[,;]/)
            : [];
        values.forEach((value) => {
          const label = String(value).trim();
          if (label) counts.set(label, (counts.get(label) || 0) + 1);
        });
      });
      return Array.from(counts.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    };

    return {
      professions: countFieldValues("profession"),
      services: countProviderValues("services_offered").length ? countProviderValues("services_offered") : countValues("skills"),
      specialties: countValues("skills"),
      languages: countValues("languages"),
      identities: countProviderValues("identity").length
        ? countProviderValues("identity")
        : countProviderValues("gender").length
          ? countProviderValues("gender")
          : countProviderValues("pronouns"),
      worksWith: countProviderValues("works_with"),
    };
  }, [providers]);

  const filteredProviders = useMemo(() => {
    let r = [...countryScopedProviders];
    if (pageCity) r = r.filter((p) => normalizeText(p.city) === normalizeText(pageCity) || cityToSlug(p.city) === cityToSlug(pageCity));
    if (querySearch) r = filterProviders(r, { search: querySearch });
    if (appliedProfession) {
      r = r.filter((provider) => normalizeText(provider.profession) === normalizeText(appliedProfession));
    }
    if (serviceModeFilter !== "all") r = r.filter((p) => {
      const m = normalizeText(p.service_delivery_mode);
      return serviceModeFilter === "online" ? m.includes("online") || m === "both" : m.includes("person") || m === "both";
    });

    if (appliedServices.length) {
      r = r.filter((provider) => {
        const services = Array.isArray(provider.services_offered)
          ? provider.services_offered
          : typeof provider.services_offered === "string"
            ? provider.services_offered.split(/[,;]/)
            : Array.isArray(provider.skills)
              ? provider.skills
              : typeof provider.skills === "string"
                ? provider.skills.split(/[,;]/)
                : [];
        return appliedServices.some((service) => services.some((value) => normalizeText(value) === normalizeText(service)));
      });
    }

    if (appliedSpecialties.length) {
      r = r.filter((provider) => {
        const skills = Array.isArray(provider.skills) ? provider.skills : typeof provider.skills === "string" ? provider.skills.split(/[,;]/) : [];
        return appliedSpecialties.some((specialty) => skills.some((skill) => normalizeText(skill) === normalizeText(specialty)));
      });
    }

    if (appliedLanguages.length) {
      r = r.filter((provider) => {
        const languages = Array.isArray(provider.languages) ? provider.languages : typeof provider.languages === "string" ? provider.languages.split(/[,;]/) : [];
        return appliedLanguages.some((language) => languages.some((value) => normalizeText(value) === normalizeText(language)));
      });
    }

    if (appliedMeeting !== "all") {
      r = r.filter((provider) => {
        const mode = normalizeText(provider.service_delivery_mode);
        return appliedMeeting === "online"
          ? mode.includes("online") || mode === "both"
          : mode.includes("person") || mode === "both";
      });
    }

    if (appliedIdentities.length) {
      r = r.filter((provider) => {
        const identities = Array.isArray(provider.identity) ? provider.identity : typeof provider.identity === "string" ? provider.identity.split(/[,;]/) : [provider.gender, provider.pronouns].filter(Boolean);
        return appliedIdentities.some((identity) => identities.some((value) => normalizeText(value) === normalizeText(identity)));
      });
    }

    if (appliedWorksWith.length) {
      r = r.filter((provider) => {
        const worksWith = Array.isArray(provider.works_with) ? provider.works_with : typeof provider.works_with === "string" ? provider.works_with.split(/[,;]/) : [];
        return appliedWorksWith.some((audience) => worksWith.some((value) => normalizeText(value) === normalizeText(audience)));
      });
    }

    return r;
  }, [countryScopedProviders, pageCity, querySearch, serviceModeFilter, appliedProfession, appliedServices, appliedSpecialties, appliedLanguages, appliedMeeting, appliedIdentities, appliedWorksWith]);

  const goToCountry = (name: string) => navigate(`${roleCopy.routeBase}/${countryToSlug(name)}`);
  const goToCity = (cName: string, cityName: string) => navigate(`${roleCopy.routeBase}/${countryToSlug(cName)}/${cityToSlug(cityName)}`);

  const handleSearch = () => {
    const q = searchInput.trim();

    if (searchMode === "location") {
      if (q) {
        const exactCountry = DIRECTORY_COUNTRIES.find((c) =>
          normalizeText(c.name) === normalizeText(q) || normalizeText(c.code) === normalizeText(q)
        );
        if (exactCountry) {
          navigate(`${roleCopy.routeBase}/${countryToSlug(exactCountry.name)}`);
          return;
        }

        const locationParts = q.split(",").map((part) => part.trim()).filter(Boolean);
        if (locationParts.length === 2) {
          const [first, second] = locationParts;
          const firstCountry = getCountryOption(first);
          const secondCountry = getCountryOption(second);
          const parsedCountry = firstCountry?.name || secondCountry?.name || "";
          const parsedCity = firstCountry ? second : secondCountry ? first : "";

          if (parsedCountry && parsedCity) {
            const matchingProvider = providers.find((provider) =>
              normalizeText(provider.country) === normalizeText(parsedCountry) &&
              (
                normalizeText(provider.city) === normalizeText(parsedCity) ||
                cityToSlug(provider.city) === cityToSlug(parsedCity)
              )
            );
            if (matchingProvider) {
              navigate(`${roleCopy.routeBase}/${countryToSlug(parsedCountry)}/${cityToSlug(parsedCity)}`);
              return;
            }
          }
        }

        const exactCity = providers.find((provider) =>
          normalizeText(provider.city) === normalizeText(q) ||
          cityToSlug(provider.city) === cityToSlug(q)
        );
        if (exactCity?.country) {
          navigate(`${roleCopy.routeBase}/${countryToSlug(exactCity.country)}/${cityToSlug(String(exactCity.city))}`);
          return;
        }

        navigate(`${roleCopy.routeBase}/results?q=${encodeURIComponent(q)}&search=location`);
        return;
      }
      navigate(roleCopy.routeBase);
      return;
    }

    if (q) {
      navigate(`${roleCopy.routeBase}/results?q=${encodeURIComponent(q)}&search=${isTherapist ? "therapist" : "coach"}`);
      return;
    }
    navigate(roleCopy.routeBase);
  };

  const toggleAdvancedValue = (value: string, values: string[], setter: (next: string[]) => void) => {
    setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  };

  const resetAdvancedSearch = () => {
    setAdvancedMeeting("all");
    setAdvancedServices([]);
    setAdvancedSpecialties([]);
    setAdvancedLanguages([]);
    setAdvancedIdentities([]);
    setAdvancedWorksWith([]);
  };

  const handleNearby = async () => {
    setGeoLoading(true);
    setGeoError("");
    try {
      const result = await detectLocation({ preferBrowserGeolocation: true });
      if (result.inferredCountry && result.inferredCity) {
        navigate(`${roleCopy.routeBase}/${countryToSlug(result.inferredCountry)}/${cityToSlug(result.inferredCity)}`);
        return;
      }
      if (result.inferredCountry) {
        navigate(`${roleCopy.routeBase}/${countryToSlug(result.inferredCountry)}`);
        return;
      }
      if (result.ok) {
        navigate(`${roleCopy.routeBase}/results?nearby=1`);
        return;
      }
      setGeoError(result.error || "Could not get location.");
    } catch (error) {
      console.error("Could not detect your location:", error);
      setGeoError("Could not get location. Check your connection and try again.");
    } finally {
      setGeoLoading(false);
    }
  };

  const headingPrimary = pageCity ? `${pluralWord} in ${pageCity}, ${pageCountry}`
    : pageCountry ? `${singularWord} Directory for ${pageCountry}`
    : querySearch ? `${pluralWord} Search Results`
    : `${pluralWord} Near You`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      {/* ── HERO ── */}
      {isTherapist ? (
        <section className="border-b border-[#e5ece8] bg-[#f4fbf8] overflow-hidden">
          <div className="relative mx-auto grid min-h-[390px] max-w-[1216px] items-stretch lg:grid-cols-[58%_42%]">
            <div className="relative z-10 flex flex-col justify-center px-6 py-10 lg:px-0 lg:py-8">
              <h1 className="max-w-[620px] text-[36px] font-bold leading-tight tracking-tight text-[#18312b] md:text-[40px]">
                Find a <span className="text-[#16845f]">Therapist</span> Near You
              </h1>
              <p className="mt-4 max-w-[560px] text-[16px] leading-7 text-[#3f5d54]">
                Find an independent therapist. One free to listen, adapt to you, and help you make real progress.
              </p>

              <div className="mt-7 max-w-[520px]">
                <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
                  <div className="relative md:w-[130px]">
                    <button
                      type="button"
                      onClick={() => setShowModeMenu((open) => !open)}
                      aria-haspopup="listbox"
                      aria-expanded={showModeMenu}
                      className="flex h-[46px] w-full items-center justify-between rounded-md border border-[#18312b] bg-[#18312b] px-4 text-sm font-semibold text-white"
                    >
                      {searchMode === "location" ? "Location" : "Therapist"}
                      <ChevronRight className={`h-4 w-4 transition-transform ${showModeMenu ? "-rotate-90" : "rotate-90"}`} />
                    </button>
                    {showModeMenu && (
                      <div className="absolute left-0 top-full z-[60] mt-1 w-[150px] overflow-hidden rounded-md border border-[#dfe8e3] bg-white shadow-lg">
                        {(["location", "provider"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setSearchMode(mode);
                              setLocationDetectionHandled(true);
                              setSearchInput("");
                              setShowSuggestions(false);
                              setShowModeMenu(false);
                            }}
                            className={`flex w-full px-4 py-3 text-left text-sm font-medium ${searchMode === mode ? "bg-[#edf7f2] text-[#16845f]" : "text-[#18312b] hover:bg-[#f4faf7]"}`}
                          >
                            {mode === "location" ? "Location" : singularWord}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#789087]" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => {
                        setLocationDetectionHandled(true);
                        setSearchInput(e.target.value);
                        setShowSuggestions(e.target.value.trim().length > 0);
                      }}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleSearch(); if (e.key === "Escape") setShowSuggestions(false); }}
                      placeholder={searchMode === "location" ? "Search location" : "Therapist name or specialty"}
                      aria-label={searchMode === "location" ? "Search location" : "Therapist name or specialty"}
                      className="h-[46px] w-full rounded-md border border-[#dfe8e3] bg-white pl-10 pr-12 text-sm text-[#18312b] outline-none placeholder:text-[#71877f] focus:border-[#16845f]"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={handleSearch}
                      aria-label={searchMode === "location" ? "Search locations" : "Search therapists"}
                      className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md bg-[#16845f] text-white transition hover:bg-[#116d4e]"
                    >
                      <Search className="h-4 w-4" />
                    </button>

                    {showSuggestions && searchInput.trim().length > 0 && (
                      <div className="absolute left-0 top-full z-50 mt-1 w-full overflow-hidden rounded-md border border-[#dfe8e3] bg-white shadow-lg">
                        {searchMode === "location" ? (() => {
                          const term = normalizeText(searchInput);
                          const locations = new Map<string, { label: string; city: string; country: string }>();

                          providers.forEach((provider) => {
                            if (provider.country && normalizeText(provider.country).includes(term)) {
                              locations.set(provider.country, { label: provider.country, city: "", country: provider.country });
                            }
                            if (provider.city && normalizeText(provider.city).includes(term)) {
                              const label = `${provider.city}, ${provider.country || ""}`.replace(/, $/, "");
                              locations.set(label, { label, city: provider.city, country: provider.country || "" });
                            }
                          });

                          DIRECTORY_COUNTRIES.forEach((country) => {
                            if (normalizeText(country.name).includes(term) || normalizeText(country.code).includes(term)) {
                              locations.set(country.name, { label: country.name, city: "", country: country.name });
                            }
                          });

                          const matches = Array.from(locations.values()).slice(0, 6);
                          return matches.length > 0 ? matches.map((location) => (
                            <button
                              key={location.label}
                              type="button"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => {
                                setShowSuggestions(false);
                                if (location.city) {
                                  navigate(`${roleCopy.routeBase}/${countryToSlug(location.country)}/${cityToSlug(location.city)}`);
                                } else {
                                  navigate(`${roleCopy.routeBase}/${countryToSlug(location.country)}`);
                                }
                              }}
                              className="flex w-full items-center gap-2 border-b border-[#edf2ef] px-4 py-3 text-left last:border-0 hover:bg-[#f4faf7]"
                            >
                              <MapPin size={14} className="shrink-0 text-[#16845f]" />
                              <span className="text-sm text-[#18312b]">{location.label}</span>
                            </button>
                          )) : <p className="px-4 py-3 text-sm text-[#71877f]">No matching locations</p>;
                        })() : (() => {
                          const term = normalizeText(searchInput);
                          const matches = providers.filter((provider) => {
                            const skills = Array.isArray(provider.skills) ? provider.skills.join(" ") : provider.skills || "";
                            return normalizeText(`${provider.full_name || ""} ${provider.display_name || ""} ${provider.headline || ""} ${skills}`).includes(term);
                          }).slice(0, 6);

                          return matches.length > 0 ? matches.map((provider) => {
                            const name = provider.full_name || provider.display_name || provider.username || "Therapist";
                            return (
                              <button
                                key={provider.user_id || provider.id || name}
                                type="button"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => navigate(`${roleCopy.profileRouteBase}/${provider.user_id || provider.id}`)}
                                className="flex w-full items-center gap-3 border-b border-[#edf2ef] px-4 py-3 text-left last:border-0 hover:bg-[#f4faf7]"
                              >
                                {provider.avatar_url ? (
                                  <img src={provider.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                                ) : (
                                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#edf7f2] text-xs font-bold text-[#16845f]">
                                    {name.charAt(0).toUpperCase()}
                                  </span>
                                )}
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-medium text-[#18312b]">{name}</span>
                                  {provider.headline && <span className="block truncate text-xs text-[#71877f]">{provider.headline}</span>}
                                </span>
                              </button>
                            );
                          }) : <p className="px-4 py-3 text-sm text-[#71877f]">No matching therapists</p>;
                        })()}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleNearby()}
                  disabled={geoLoading}
                  className="mt-2 inline-flex items-center gap-1.5 self-start rounded-md px-2 py-1 text-sm font-medium text-[#087f99] transition hover:bg-white/70 disabled:cursor-wait disabled:opacity-60"
                >
                  <MapPin className="h-4 w-4" />
                  {geoLoading ? "Finding your location…" : "Use my current location"}
                </button>
              </div>

              <div className="mt-6 flex items-center gap-10">
                <div>
                  <p className="text-[28px] font-bold leading-none text-[#18312b]">10,765</p>
                  <p className="mt-2 text-[13px] leading-tight text-[#18312b]">therapists and practices</p>
                  <p className="mt-2 text-[11px] text-[#71877f]">As of 12 December 2026</p>
                </div>
                <div className="h-16 w-px bg-[#d0ddd7]" />
                <div>
                  <p className="text-[28px] font-bold leading-none text-[#18312b]">3,706</p>
                  <p className="mt-2 text-[13px] leading-tight text-[#18312b]">updated in the last 90 days</p>
                </div>
              </div>
              {geoError && <p className="mt-3 text-sm text-red-600">{geoError}</p>}
            </div>

            <div className="group relative hidden min-h-[390px] overflow-hidden lg:flex lg:items-end lg:justify-end">
              <div className="absolute inset-y-8 left-4 right-0">
                <img
                  src={illustration}
                  alt="Serene wellness and meditation setting"
                  className="absolute inset-0 h-full w-full object-contain object-right-bottom transition-opacity duration-700 group-hover:opacity-0"
                />
                <img
                  src="/therapist-directory-avatar-hover.png"
                  alt="Wellness professional in a calm fitness pose"
                  className="absolute inset-0 h-full w-full scale-105 object-contain object-right-bottom opacity-0 transition-all duration-700 group-hover:scale-100 group-hover:opacity-100"
                />
              </div>
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#f4fbf8] via-transparent to-transparent" />
            </div>
          </div>
        </section>
      ) : (
        <section className="relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] w-screen overflow-hidden border-b border-[#e5ece8] bg-[#f4fbf8]">
          <div className="relative mx-auto grid min-h-[390px] max-w-[1216px] items-stretch lg:grid-cols-[58%_42%]">
            <div className="relative z-10 flex flex-col justify-center px-6 py-10 lg:px-0 lg:py-8">
              <h1 className="max-w-[620px] text-[36px] font-bold leading-tight tracking-tight text-[#18312b] md:text-[40px]">
                Find a <span className="text-[#16845f]">Coach</span> Near You
              </h1>
              <p className="mt-4 max-w-[560px] text-[16px] leading-7 text-[#3f5d54]">
                Find an independent coach. One ready to listen, challenge you, and help you make real progress.
              </p>

              <div className="mt-7 max-w-[520px]">
                <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
                  <div className="relative md:w-[130px]">
                    <button
                      type="button"
                      onClick={() => setShowModeMenu((open) => !open)}
                      aria-haspopup="listbox"
                      aria-expanded={showModeMenu}
                      className="flex h-[46px] w-full items-center justify-between rounded-md border border-[#18312b] bg-[#18312b] px-4 text-sm font-semibold text-white"
                    >
                      {searchMode === "location" ? "Location" : "Coach"}
                      <ChevronRight className={`h-4 w-4 transition-transform ${showModeMenu ? "-rotate-90" : "rotate-90"}`} />
                    </button>
                    {showModeMenu && (
                      <div className="absolute left-0 top-full z-[60] mt-1 w-[150px] overflow-hidden rounded-md border border-[#dfe8e3] bg-white shadow-lg">
                        {(["location", "provider"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setSearchMode(mode);
                              setLocationDetectionHandled(true);
                              setSearchInput("");
                              setShowSuggestions(false);
                              setShowModeMenu(false);
                            }}
                            className={`flex w-full px-4 py-3 text-left text-sm font-medium ${searchMode === mode ? "bg-[#edf7f2] text-[#16845f]" : "text-[#18312b] hover:bg-[#f4faf7]"}`}
                          >
                            {mode === "location" ? "Location" : "Coach"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#789087]" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => {
                        setLocationDetectionHandled(true);
                        setSearchInput(e.target.value);
                        setShowSuggestions(e.target.value.trim().length > 0);
                      }}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleSearch(); if (e.key === "Escape") setShowSuggestions(false); }}
                      placeholder={searchMode === "location" ? "Search location" : "Coach name or specialty"}
                      aria-label={searchMode === "location" ? "Search location" : "Coach name or specialty"}
                      className="h-[46px] w-full rounded-md border border-[#dfe8e3] bg-white pl-10 pr-12 text-sm text-[#18312b] outline-none placeholder:text-[#71877f] focus:border-[#16845f]"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={handleSearch}
                      aria-label={searchMode === "location" ? "Search locations" : "Search coaches"}
                      className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md bg-[#16845f] text-white transition hover:bg-[#116d4e]"
                    >
                      <Search className="h-4 w-4" />
                    </button>

                    {showSuggestions && searchInput.trim().length > 0 && (
                      <div className="absolute left-0 top-full z-50 mt-1 w-full overflow-hidden rounded-md border border-[#dfe8e3] bg-white shadow-lg">
                        {searchMode === "location" ? (() => {
                          const term = normalizeText(searchInput);
                          const locations = new Map<string, { label: string; city: string; country: string }>();

                          providers.forEach((provider) => {
                            if (provider.country && normalizeText(provider.country).includes(term)) {
                              locations.set(provider.country, { label: provider.country, city: "", country: provider.country });
                            }
                            if (provider.city && normalizeText(provider.city).includes(term)) {
                              const label = `${provider.city}, ${provider.country || ""}`.replace(/, $/, "");
                              locations.set(label, { label, city: provider.city, country: provider.country || "" });
                            }
                          });

                          DIRECTORY_COUNTRIES.forEach((country) => {
                            if (normalizeText(country.name).includes(term) || normalizeText(country.code).includes(term)) {
                              locations.set(country.name, { label: country.name, city: "", country: country.name });
                            }
                          });

                          return Array.from(locations.values()).slice(0, 6).map((location) => (
                            <button
                              key={location.label}
                              type="button"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => {
                                setShowSuggestions(false);
                                if (location.city) {
                                  navigate(`${roleCopy.routeBase}/${countryToSlug(location.country)}/${cityToSlug(location.city)}`);
                                } else {
                                  navigate(`${roleCopy.routeBase}/${countryToSlug(location.country)}`);
                                }
                              }}
                              className="flex w-full items-center gap-2 border-b border-[#edf2ef] px-4 py-3 text-left last:border-0 hover:bg-[#f4faf7]"
                            >
                              <MapPin size={14} className="shrink-0 text-[#16845f]" />
                              <span className="text-sm text-[#18312b]">{location.label}</span>
                            </button>
                          ));
                        })() : (() => {
                          const term = normalizeText(searchInput);
                          const matches = providers.filter((provider) => {
                            const skills = Array.isArray(provider.skills) ? provider.skills.join(" ") : provider.skills || "";
                            return normalizeText(`${provider.full_name || ""} ${provider.display_name || ""} ${provider.headline || ""} ${skills}`).includes(term);
                          }).slice(0, 6);

                          return matches.length > 0 ? matches.map((provider) => {
                            const name = provider.full_name || provider.display_name || provider.username || "Coach";
                            return (
                              <button
                                key={provider.user_id || provider.id || name}
                                type="button"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => navigate(`${roleCopy.profileRouteBase}/${provider.user_id || provider.id}`)}
                                className="flex w-full items-center gap-3 border-b border-[#edf2ef] px-4 py-3 text-left last:border-0 hover:bg-[#f4faf7]"
                              >
                                {provider.avatar_url ? (
                                  <img src={provider.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                                ) : (
                                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#edf7f2] text-xs font-bold text-[#16845f]">
                                    {name.charAt(0).toUpperCase()}
                                  </span>
                                )}
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-medium text-[#18312b]">{name}</span>
                                  {provider.headline && <span className="block truncate text-xs text-[#71877f]">{provider.headline}</span>}
                                </span>
                              </button>
                            );
                          }) : <p className="px-4 py-3 text-sm text-[#71877f]">No matching coaches</p>;
                        })()}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleNearby()}
                  disabled={geoLoading}
                  className="mt-2 inline-flex items-center gap-1.5 self-start rounded-md px-2 py-1 text-sm font-medium text-[#087f99] transition hover:bg-white/70 disabled:cursor-wait disabled:opacity-60"
                >
                  <MapPin className="h-4 w-4" />
                  {geoLoading ? "Finding your location…" : "Use my current location"}
                </button>
              </div>

              <div className="mt-6 flex items-center gap-10">
                <div>
                  <p className="text-[28px] font-bold leading-none text-[#18312b]">{loading ? "..." : providers.length}</p>
                  <p className="mt-2 text-[13px] leading-tight text-[#18312b]">coaches and practices</p>
                  <p className="mt-2 text-[11px] text-[#71877f]">As of 12 December 2026</p>
                </div>
                <div className="h-16 w-px bg-[#d0ddd7]" />
                <div>
                  <p className="text-[28px] font-bold leading-none text-[#18312b]">{DIRECTORY_COUNTRIES.length}</p>
                  <p className="mt-2 text-[13px] leading-tight text-[#18312b]">updated in the last 90 days</p>
                </div>
              </div>
              {geoError && <p className="mt-3 text-sm text-red-600">{geoError}</p>}
            </div>

            <div className="group relative hidden min-h-[390px] overflow-hidden lg:flex lg:items-end lg:justify-end">
              <div className="absolute inset-y-8 left-4 right-0">
                <img
                  src="/coach-directory-hero.png"
                  alt="Confident coach in a goal-setting workspace"
                  className="absolute inset-0 h-full w-full object-contain object-right-bottom"
                />
              </div>
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#f4fbf8] via-transparent to-transparent" />
            </div>
          </div>
        </section>
      )}

      <div className={`mx-auto ${isResultsPage ? "max-w-[1170px] px-4 py-8 md:px-0" : "max-w-[1220px] px-6 py-12"}`}>
        {error && <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        {/* ── RESULTS PAGE ── */}
        {isResultsPage ? (
          <div>
            <div className="mb-5 border-b border-[#d8dedb] pb-2">
              <div className="flex flex-wrap items-center gap-3">
                {([
                  { value: "all", label: "All" },
                  { value: "in_person", label: "In-person" },
                  { value: "online", label: isTherapist ? "Online therapy" : "Online coaching" },
                ] as const).map((mode) => (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setServiceModeFilter(mode.value)}
                    className={`rounded-full px-5 py-2 text-[14px] font-medium transition ${
                      serviceModeFilter === mode.value
                        ? "bg-[#087f99] text-white"
                        : "bg-[#f4f1ee] text-[#18312b] hover:bg-[#eae6e2]"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-6 flex flex-wrap items-center gap-3">
              <div className="flex h-10 items-center overflow-hidden rounded-lg border border-[#dfe3e1] bg-white">
                <button
                  type="button"
                  onClick={() => pageCountry ? goToCountry(pageCountry) : setSearchInput("")}
                  className="inline-flex h-full items-center gap-2 bg-[#087f99] px-3 text-sm font-medium text-white transition hover:bg-[#066b80]"
                  aria-label={pageCountry ? `Browse ${pageCountry}` : "Choose a location"}
                >
                  <MapPin className="h-4 w-4" />
                  <span>{pageCity || pageCountry || "Choose location"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleNearby()}
                  disabled={geoLoading}
                  className="inline-flex h-full items-center gap-2 px-3 text-sm text-[#18312b] transition hover:bg-[#f4fbf8] disabled:cursor-wait disabled:opacity-60"
                >
                  <LocateFixed className="h-4 w-4 text-[#087f99]" />
                  {geoLoading ? "Finding…" : "Near me"}
                </button>
              </div>

              {[
                {
                  label: "By profession",
                  value: appliedProfession,
                  options: providerOptions.professions,
                  onChange: setAppliedProfession,
                },
                {
                  label: "By identity",
                  value: appliedIdentities[0] || "",
                  options: providerOptions.identities,
                  onChange: (value: string) => setAppliedIdentities(value ? [value] : []),
                },
                {
                  label: "By speciality",
                  value: appliedSpecialties[0] || "",
                  options: providerOptions.specialties,
                  onChange: (value: string) => setAppliedSpecialties(value ? [value] : []),
                },
                {
                  label: "By service",
                  value: appliedServices[0] || "",
                  options: providerOptions.services,
                  onChange: (value: string) => setAppliedServices(value ? [value] : []),
                },
              ].map((filter) => (
                <div key={filter.label} className="relative">
                  <select
                    value={filter.value}
                    onChange={(event) => filter.onChange(event.target.value)}
                    aria-label={filter.label}
                    className={`h-9 appearance-none rounded-lg border border-[#dfe3e1] bg-white py-2 pl-3 pr-8 text-sm text-[#52615b] outline-none transition hover:border-[#9aa9a2] focus:border-[#087f99] ${
                      filter.label === "By profession" ? "w-[154px]" :
                      filter.label === "By identity" ? "w-[130px]" :
                      filter.label === "By speciality" ? "w-[146px]" :
                      "w-[129px]"
                    }`}
                  >
                    <option value="">{filter.label}</option>
                    {filter.options.map((option) => (
                      <option key={option.label} value={option.label}>
                        {option.label} ({option.count})
                      </option>
                    ))}
                  </select>
                  <ChevronRight className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rotate-90 text-[#71877f]" />
                </div>
              ))}

              <button
                type="button"
                onClick={() => {
                  setAdvancedMeeting(appliedMeeting);
                  setAdvancedServices(appliedServices);
                  setAdvancedSpecialties(appliedSpecialties);
                  setAdvancedLanguages(appliedLanguages);
                  setAdvancedIdentities(appliedIdentities);
                  setAdvancedWorksWith(appliedWorksWith);
                  setShowAdvancedSearch(true);
                }}
                className="ml-auto inline-flex h-9 items-center gap-2 px-2 text-sm font-medium text-[#18312b] transition hover:text-[#087f99]"
              >
                Advanced search
                <ChevronRight className="h-4 w-4 rotate-90" />
              </button>
            </div>

            {geoError && <p className="mb-4 text-sm text-red-600" role="alert">{geoError}</p>}

            {/* Cards */}
            {loading ? (
              <div className="rounded-xl border border-border bg-muted py-20 text-center">
                <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary mb-3" />
                <p className="text-sm text-muted-foreground">Loading {pluralWord.toLowerCase()}...</p>
              </div>
            ) : !filteredProviders.length ? (
              <div className="rounded-xl border border-dashed border-border bg-muted py-20 text-center">
                <p className="text-lg font-semibold text-foreground mb-1">{roleCopy.emptyTitle}</p>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">{roleCopy.emptyDescription}</p>
                <button
                  onClick={() => navigate(roleCopy.routeBase)}
                  className="rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition"
                >
                  Browse All Countries
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredProviders.slice(0, visibleResults).map((provider) => {
                  const pId = provider.user_id || provider.id;
                  const name = provider.full_name || provider.display_name || provider.username || singularWord;
                  const verified = String(provider.kyc_status || provider.verification_status || "").toLowerCase() === "approved" || Boolean(provider.is_verified);
                  const co = getCountryOption(provider.country || provider.country_code || "");
                  const location = [provider.city, co?.name || provider.country].filter(Boolean).join(", ");
                  const specialties = asTagList(provider.skills);
                  const languages = asTagList(provider.languages);
                  const biography = provider.bio || provider.headline || `Verified ${singularWord.toLowerCase()} profile on Coursevia.`;

                  return (
                    <article
                      key={pId}
                      className="overflow-hidden border border-[#dfe3e1] bg-white"
                    >
                      <div className="grid md:min-h-[322px] md:grid-cols-[205px_minmax(0,1fr)_210px]">
                        <div className="hidden items-start justify-center p-5 md:flex">
                          <div className="h-[156px] w-[168px] overflow-hidden rounded-lg border border-[#edf2ef] bg-[#f7faf8]">
                            {provider.avatar_url ? (
                              <img src={provider.avatar_url} alt={name} className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-[#edf7f2] text-6xl font-bold text-[#16845f]">
                                {name.charAt(0).toUpperCase()}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 px-5 py-4 md:px-0 md:py-6">
                          <div className="flex items-center gap-1.5">
                            <h3 className="truncate text-[18px] font-bold leading-tight text-[#18312b] md:text-[22px]">{name}</h3>
                            {verified && <ShieldCheck className="h-5 w-5 shrink-0 text-[#16845f] md:h-6 md:w-6" />}
                          </div>
                          <p className="mt-1 text-[12px] font-medium text-[#18312b] md:text-[14px]">
                            {provider.headline || roleCopy.defaultHeadline}
                          </p>

                          <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_250px] md:gap-4">
                            <div className="space-y-1.5">
                              {specialties.slice(0, 3).map((specialty) => (
                                <p key={specialty} className="flex items-start gap-2 text-[12px] leading-5 text-[#18312b] md:text-[14px] md:leading-[22px]">
                                  <span className="mt-0.5 text-[#789087]">–</span>
                                  <span>{specialty}</span>
                                </p>
                              ))}
                              {languages.slice(0, 1).map((language) => (
                                <p key={language} className="flex items-start gap-2 text-[12px] leading-5 text-[#18312b] md:text-[14px] md:leading-[22px]">
                                  <span className="mt-0.5 text-[#789087]">–</span>
                                  <span>{language}</span>
                                </p>
                              ))}
                            </div>
                            <div className="space-y-2 text-[12px] text-[#18312b] md:pt-1 md:text-[14px]">
                              <p className="flex items-center gap-2">
                                <span className="flex h-4 w-4 items-center justify-center text-[#789087]">
                                  <Users className="h-3.5 w-3.5" />
                                </span>
                                <span>{getServiceModeLabel(provider.service_delivery_mode)}</span>
                              </p>
                              {location && (
                                <p className="flex items-start gap-2">
                                  <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-[#789087]" />
                                  <span>{location}</span>
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="mt-4 border-t border-[#edf2ef] pt-3.5 md:mt-4 md:pt-4">
                            <p className="line-clamp-3 text-[12px] leading-5 text-[#18312b] md:text-[14px] md:leading-[23px]">
                              {biography}
                              <button
                                type="button"
                                onClick={() => navigate(`${roleCopy.profileRouteBase}/${pId}`)}
                                className="ml-1 font-semibold text-[#1685a0] hover:underline"
                              >
                                See more →
                              </button>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start justify-center gap-1.5 border-t border-[#edf2ef] px-5 py-2.5 md:flex-col md:justify-start md:border-l md:border-t-0 md:px-5 md:pt-7">
                          <button
                            type="button"
                            onClick={() => navigate(`${roleCopy.profileRouteBase}/${pId}`)}
                            className="inline-flex h-[42px] flex-1 items-center justify-center gap-2 rounded-md bg-[#087f99] px-3 text-[13px] font-semibold text-white transition hover:bg-[#066b80] md:w-full md:flex-none md:text-[14px]"
                          >
                            <MessageCircle className="h-4 w-4" />
                            Send enquiry
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`${roleCopy.profileRouteBase}/${pId}`)}
                            className="h-[42px] flex-1 rounded-md border border-[#087f99] bg-white px-3 text-[13px] font-semibold text-[#18312b] transition hover:bg-[#edf7f2] md:w-full md:flex-none md:text-[14px]"
                          >
                            Profile
                          </button>
                          <p className="hidden items-center justify-center gap-1.5 rounded-full border border-[#b9dfce] bg-[#f1faf5] px-2.5 py-1.5 text-[11px] font-semibold text-[#18312b] md:flex">
                            <span className="h-2 w-2 rounded-full bg-[#3fb67f]" /> Taking new clients
                          </p>
                        </div>
                      </div>


                    </article>
                  );
                })}
              </div>
            )}

            {!loading && filteredProviders.length > visibleResults && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleResults((count) => count + 6)}
                  className="rounded-lg border border-[#d0ddd7] bg-white px-6 py-3 text-sm font-semibold text-[#18312b] shadow-sm transition hover:border-[#16845f] hover:text-[#16845f]"
                >
                  {`Load more ${pluralWord.toLowerCase()}`}
                </button>
              </div>
            )}

            {pageCountry && cityOptions.length > 0 && (
              <section className="relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] mt-10 w-screen overflow-hidden bg-[#17558f]">
                <div className="mx-auto max-w-[1180px] px-6 py-9 md:px-10">
                  <h2 className="mb-6 text-center text-[24px] font-bold text-white">Therapists by city</h2>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-12">
                    {cityOptions.slice(0, 24).map((city) => {
                      const cityCount = countryScopedProviders.filter((provider) => cityToSlug(provider.city) === city.slug).length;
                      return (
                        <button
                          key={city.slug}
                          type="button"
                          onClick={() => goToCity(pageCountry, city.name)}
                          className="flex h-[58px] flex-col items-center justify-center rounded-md bg-white px-2 text-center transition hover:-translate-y-0.5"
                        >
                          <span className="w-full truncate text-[11px] font-semibold text-[#18312b]">{city.name}</span>
                          <span className="mt-1 text-[10px] text-[#557068]">{cityCount}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </div>

        ) : (
          /* ── HOME PAGE ── */
          <>
            {/* Country directory */}
            <section className="relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] w-screen overflow-hidden bg-[#17558f]">
              <div className="mx-auto max-w-[1180px] px-6 py-10 md:px-10 md:py-11">
                <h2 className="mx-auto max-w-[520px] text-center text-[28px] font-light leading-tight text-white md:text-[31px]">
                  Find nearby <span className="font-bold">psychologists</span>
                  <br />and <span className="font-bold">therapists</span>
                </h2>

                {countryStats.length ? (
                  <div className="mt-8 grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
                    {countryStats.slice(0, 24).map((country) => (
                      <button
                        key={country.code}
                        type="button"
                        onClick={() => goToCountry(country.name)}
                        aria-label={`Find therapists in ${country.name}`}
                        className="group mx-auto flex h-[82px] w-full max-w-[82px] flex-col items-center justify-center rounded-md bg-white px-2 text-center shadow-[0_1px_2px_rgba(15,61,101,0.12)] transition hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <span className="mb-2 text-[25px] leading-none">{country.flag}</span>
                        <span className="w-full truncate text-[11px] leading-tight text-[#18312b]" title={country.name}>
                          {country.name === "United States" ? "United..." : country.name === "United Arab Emirates" ? "United Arab..." : country.name === "United Kingdom" ? "United..." : country.name}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-8 text-center text-sm text-white/70">No country locations have been added by providers yet.</p>
                )}
              </div>
            </section>

            {cityStats.length > 0 && (
              <section className="mt-12">
                <div className="mb-6">
                  <h2 className="text-2xl font-bold text-foreground">Browse {pluralWord} by City</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Explore available locations from verified provider profiles</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {cityStats.slice(0, 24).map((city) => (
                    <button
                      key={`${city.country}-${city.name}`}
                      type="button"
                      onClick={() => navigate(`${roleCopy.routeBase}/${countryToSlug(city.country)}/${cityToSlug(city.name)}`)}
                      className="flex items-center justify-between rounded-md border border-border bg-white px-4 py-3 text-left transition hover:border-primary hover:bg-primary/5"
                    >
                      <span>
                        <span className="block text-sm font-semibold text-foreground">{city.name}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{city.country}</span>
                      </span>
                      <span className="ml-3 shrink-0 text-xs font-semibold text-primary">{city.count}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* How it works */}
            <section className="mt-16">
              <div className="mb-8">
                <h2 className="text-2xl font-bold text-foreground">How It Works</h2>
                <p className="text-sm text-muted-foreground mt-1">Three simple steps to find and book your {singularWord.toLowerCase()}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {[
                  { num: "1", title: `Browse ${pluralWord}`, body: `Search by location, specialty, or availability. Compare profiles and credentials side by side.` },
                  { num: "2", title: "Book Your Session", body: `Choose online or in-person. Pick a time that works for you and confirm instantly.` },
                  { num: "3", title: "Start Your Journey", body: `Meet your ${singularWord.toLowerCase()} and begin working toward your goals with professional guidance.` },
                ].map((step) => (
                  <div key={step.num} className="rounded-xl border border-border bg-white p-6 shadow-sm">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary mb-4">
                      {step.num}
                    </div>
                    <h3 className="text-sm font-semibold text-foreground mb-2">{step.title}</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">{step.body}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* FAQ */}
            <section className="relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] mt-16 w-screen border-y border-[#dfe8e3] bg-[#f7faf8]">
              <div className="mx-auto grid max-w-[1216px] gap-8 px-6 py-10 md:px-10 md:py-12 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-12">
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#16845f]">Frequently asked questions</p>
                  <h2 className="text-2xl font-bold leading-tight text-[#18312b] md:text-3xl">
                    Find {pluralWord} anywhere
                  </h2>
                  <p className="mt-3 max-w-sm text-sm leading-6 text-[#557068]">
                    Search by country, city, specialty, or availability. Compare profiles before booking.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-1.5">
                    {DIRECTORY_COUNTRIES.filter((country) =>
                      countryStats.some((option) => normalizeText(option.name) === normalizeText(country.name))
                    ).slice(0, 12).map((country) => (
                      <button
                        key={country.code}
                        type="button"
                        onClick={() => goToCountry(country.name)}
                        className="rounded-md border border-[#dfe8e3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#18312b] transition hover:border-[#16845f] hover:text-[#16845f]"
                      >
                        {country.flag} {country.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-[#dfe8e3] border-y border-[#dfe8e3]">
                  {FAQ_ITEMS(singularWord).map((item, i) => {
                    const isOpen = openFaq === i;
                    return (
                      <div key={i} className="bg-transparent">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-4 py-4 text-left"
                          onClick={() => setOpenFaq(isOpen ? null : i)}
                        >
                          <span className="text-sm font-semibold text-[#18312b]">{item.q}</span>
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#cfe0d7] text-[#16845f]">
                            <ChevronRight className={`h-4 w-4 transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`} />
                          </span>
                        </button>
                        {isOpen && (
                          <div className="pb-4 pr-10">
                            <p className="text-sm leading-6 text-[#557068]">{item.a}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}
      </div>

      {showAdvancedSearch && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#18312b]/55 p-3 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowAdvancedSearch(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="advanced-search-title"
            className="flex max-h-[82vh] w-full max-w-[620px] flex-col overflow-hidden rounded-lg bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-start justify-between border-b border-[#e5ece8] px-6 py-5">
              <div>
                <h2 id="advanced-search-title" className="text-xl font-bold text-[#18312b]">Advanced search</h2>
                <p className="mt-1 text-xs text-[#557068]">
                  {loading ? "Loading providers..." : `${filteredProviders.length} ${pluralWord.toLowerCase()} found`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvancedSearch(false)}
                aria-label="Close advanced search"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#18312b] transition hover:bg-[#edf7f2]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <section>
                <h3 className="mb-3 text-sm font-semibold text-[#18312b]">Meeting preference</h3>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { value: "online", label: "Online", icon: Video },
                    { value: "in_person", label: "In-person", icon: Users },
                  ] as const).map((option) => {
                    const Icon = option.icon;
                    const active = advancedMeeting === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setAdvancedMeeting(active ? "all" : option.value)}
                        className={`flex h-[88px] flex-col items-center justify-center rounded-md border text-sm font-semibold transition ${active ? "border-[#16845f] bg-[#edf7f2] text-[#16845f]" : "border-[#dfe8e3] bg-white text-[#18312b] hover:border-[#16845f]/60"}`}
                      >
                        <Icon className="mb-2 h-5 w-5" />
                        {option.label}
                        <span className={`mt-2 h-4 w-4 rounded border ${active ? "border-[#16845f] bg-[#16845f]" : "border-[#cbd7d1] bg-white"}`} />
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="my-5 h-px bg-[#edf2ef]" />

              <section>
                <h3 className="mb-3 text-sm font-semibold text-[#18312b]">Services</h3>
                <div className="grid gap-2 md:grid-cols-2">
                  {providerOptions.services.slice(0, 12).map((option) => {
                    const active = advancedServices.includes(option.label);
                    return (
                      <button
                        key={option.label}
                        type="button"
                        onClick={() => toggleAdvancedValue(option.label, advancedServices, setAdvancedServices)}
                        className={`flex h-12 items-center justify-between rounded-md border px-3 text-left text-xs transition ${active ? "border-[#16845f] bg-[#edf7f2]" : "border-[#dfe8e3] bg-white hover:border-[#16845f]/60"}`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={`h-4 w-4 shrink-0 rounded border ${active ? "border-[#16845f] bg-[#16845f]" : "border-[#cbd7d1] bg-white"}`} />
                          <span className="truncate text-[#18312b]">{option.label}</span>
                        </span>
                        <span className="ml-2 shrink-0 text-[11px] text-[#557068]">({option.count})</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="my-5 h-px bg-[#edf2ef]" />

              <section>
                <h3 className="mb-3 text-sm font-semibold text-[#18312b]">Specialties</h3>
                <div className="flex flex-wrap gap-2">
                  {providerOptions.specialties.slice(0, 18).map((option) => {
                    const active = advancedSpecialties.includes(option.label);
                    return (
                      <button
                        key={option.label}
                        type="button"
                        onClick={() => toggleAdvancedValue(option.label, advancedSpecialties, setAdvancedSpecialties)}
                        className={`rounded-full border px-3 py-2 text-xs transition ${active ? "border-[#16845f] bg-[#16845f] text-white" : "border-[#dfe8e3] bg-white text-[#18312b] hover:border-[#16845f]"}`}
                      >
                        {option.label} <span className={active ? "text-white/80" : "text-[#557068]"}>({option.count})</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="my-5 h-px bg-[#edf2ef]" />

              {providerOptions.identities.length > 0 && (
                <>
                  <section>
                    <h3 className="mb-3 text-sm font-semibold text-[#18312b]">Identity</h3>
                    <div className="flex flex-wrap gap-2">
                      {providerOptions.identities.slice(0, 14).map((option) => {
                        const active = advancedIdentities.includes(option.label);
                        return (
                          <button
                            key={option.label}
                            type="button"
                            onClick={() => toggleAdvancedValue(option.label, advancedIdentities, setAdvancedIdentities)}
                            className={`rounded-full border px-3 py-2 text-xs transition ${active ? "border-[#16845f] bg-[#16845f] text-white" : "border-[#dfe8e3] bg-white text-[#18312b] hover:border-[#16845f]"}`}
                          >
                            {option.label} <span className={active ? "text-white/80" : "text-[#557068]"}>({option.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                  <div className="my-5 h-px bg-[#edf2ef]" />
                </>
              )}

              {providerOptions.worksWith.length > 0 && (
                <>
                  <section>
                    <h3 className="mb-3 text-sm font-semibold text-[#18312b]">Works with</h3>
                    <div className="flex flex-wrap gap-2">
                      {providerOptions.worksWith.slice(0, 14).map((option) => {
                        const active = advancedWorksWith.includes(option.label);
                        return (
                          <button
                            key={option.label}
                            type="button"
                            onClick={() => toggleAdvancedValue(option.label, advancedWorksWith, setAdvancedWorksWith)}
                            className={`rounded-full border px-3 py-2 text-xs transition ${active ? "border-[#16845f] bg-[#16845f] text-white" : "border-[#dfe8e3] bg-white text-[#18312b] hover:border-[#16845f]"}`}
                          >
                            {option.label} <span className={active ? "text-white/80" : "text-[#557068]"}>({option.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                  <div className="my-5 h-px bg-[#edf2ef]" />
                </>
              )}

              <section>
                <h3 className="mb-3 text-sm font-semibold text-[#18312b]">Language</h3>
                {providerOptions.languages.length ? (
                  <select
                    value={advancedLanguages[0] || ""}
                    onChange={(event) => setAdvancedLanguages(event.target.value ? [event.target.value] : [])}
                    className="h-12 w-full rounded-md border border-[#dfe8e3] bg-white px-3 text-sm text-[#18312b] outline-none focus:border-[#16845f]"
                  >
                    <option value="">Select preferred language</option>
                    {providerOptions.languages.map((option) => (
                      <option key={option.label} value={option.label}>{option.label} ({option.count})</option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-[#71877f]">No language data has been added to provider profiles.</p>
                )}
              </section>
            </div>

            <div className="flex shrink-0 gap-3 border-t border-[#e5ece8] bg-white px-6 py-4">
              <button
                type="button"
                onClick={resetAdvancedSearch}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md border border-[#dfe8e3] text-sm font-semibold text-[#18312b] hover:bg-[#f4faf7]"
              >
                <RotateCcw className="h-4 w-4" /> Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setAppliedMeeting(advancedMeeting);
                  setAppliedServices(advancedServices);
                  setAppliedSpecialties(advancedSpecialties);
                  setAppliedLanguages(advancedLanguages);
                  setAppliedIdentities(advancedIdentities);
                  setAppliedWorksWith(advancedWorksWith);
                  setServiceModeFilter(advancedMeeting);
                  setShowAdvancedSearch(false);
                }}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md bg-[#16845f] text-sm font-semibold text-white hover:bg-[#116d4e]"
              >
                <Search className="h-4 w-4" /> Apply filters ({filteredProviders.length})
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
};

export default ProviderDirectoryPage;
