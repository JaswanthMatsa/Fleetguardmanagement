import React, { useState, useRef, useEffect } from 'react';
import { Search, MapPin, Check, ChevronDown, X, Navigation } from 'lucide-react';
import type { IndianCity } from '../data/indian-cities';

interface CitySearchComboboxProps {
  label: string;
  icon?: React.ReactNode;
  selectedCity: IndianCity | null;
  cities: IndianCity[];
  onSelectCity: (city: IndianCity) => void;
  placeholder?: string;
  themeColor?: 'cyan' | 'purple' | 'emerald' | 'amber';
}

export const CitySearchCombobox: React.FC<CitySearchComboboxProps> = ({
  label,
  icon,
  selectedCity,
  cities,
  onSelectCity,
  placeholder = 'Search by city or state (e.g. Hyderabad, Punjab, Mumbai)...',
  themeColor = 'cyan'
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStateFilter, setSelectedStateFilter] = useState<string>('ALL');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Unique list of states for quick filter pills
  const availableStates = Array.from(new Set(cities.map((c) => c.state))).sort();

  // Filtered cities based on search query and state filter
  const filteredCities = cities.filter((city) => {
    const matchesState = selectedStateFilter === 'ALL' || city.state.toLowerCase() === selectedStateFilter.toLowerCase();
    if (!matchesState) return false;

    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase().trim();
    return (
      city.name.toLowerCase().includes(query) ||
      city.state.toLowerCase().includes(query) ||
      city.hubName.toLowerCase().includes(query) ||
      city.category.toLowerCase().includes(query)
    );
  });

  const borderFocusClasses = {
    cyan: 'focus:border-cyan-500 focus:ring-cyan-500',
    purple: 'focus:border-purple-500 focus:ring-purple-500',
    emerald: 'focus:border-emerald-500 focus:ring-emerald-500',
    amber: 'focus:border-amber-500 focus:ring-amber-500'
  }[themeColor];

  const pillActiveClasses = {
    cyan: 'bg-cyan-500 text-black font-bold shadow-md shadow-cyan-500/30',
    purple: 'bg-purple-500 text-white font-bold shadow-md shadow-purple-500/30',
    emerald: 'bg-emerald-500 text-black font-bold shadow-md shadow-emerald-500/30',
    amber: 'bg-amber-500 text-black font-bold shadow-md shadow-amber-500/30'
  }[themeColor];

  return (
    <div className="relative w-full space-y-1.5" ref={containerRef}>
      <label className="text-[11px] font-mono font-semibold text-slate-300 uppercase tracking-wider flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          {icon || <MapPin className="w-3.5 h-3.5 text-cyan-400" />}
          {label}
        </span>
        {selectedCity && (
          <span className="text-[10px] font-mono text-cyan-400 px-1.5 py-0.2 rounded bg-cyan-950/40 border border-cyan-800/40">
            {selectedCity.state}
          </span>
        )}
      </label>

      {/* Combobox Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-left text-xs font-mono text-white flex items-center justify-between transition-all hover:border-slate-700 cursor-pointer shadow-inner ${
          isOpen ? 'ring-1 ring-cyan-500 border-cyan-500' : ''
        }`}
      >
        <div className="flex items-center gap-2 truncate pr-2">
          <div className="w-2 h-2 rounded-full bg-cyan-400 flex-shrink-0 animate-pulse" />
          {selectedCity ? (
            <div className="truncate">
              <span className="font-bold text-white">{selectedCity.name}</span>
              <span className="text-slate-400 ml-1.5 text-[11px]">({selectedCity.state})</span>
            </div>
          ) : (
            <span className="text-slate-500 italic">Select City or Search State...</span>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180 text-cyan-400' : ''}`} />
      </button>

      {/* Dropdown Popover */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 z-[100] mt-1.5 rounded-2xl bg-slate-950 border border-slate-700 shadow-2xl backdrop-blur-2xl overflow-hidden animate-fade-in flex flex-col max-h-[380px]">
          {/* Search Input Bar */}
          <div className="p-2.5 border-b border-slate-800 bg-slate-900/90 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 flex-shrink-0 ml-1" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={placeholder}
              className={`w-full bg-transparent text-xs font-mono text-white placeholder-slate-500 focus:outline-none ${borderFocusClasses}`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick State Filter Pills */}
          <div className="p-2 border-b border-slate-800/80 bg-slate-950/60 flex items-center gap-1.5 overflow-x-auto py-1.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setSelectedStateFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-all cursor-pointer ${
                selectedStateFilter === 'ALL'
                  ? pillActiveClasses
                  : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              All India ({cities.length})
            </button>
            {availableStates.map((state) => (
              <button
                key={state}
                type="button"
                onClick={() => setSelectedStateFilter(state)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-all cursor-pointer ${
                  selectedStateFilter === state
                    ? pillActiveClasses
                    : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {state}
              </button>
            ))}
          </div>

          {/* Cities List */}
          <div className="overflow-y-auto max-h-[260px] divide-y divide-slate-900 p-1.5">
            {filteredCities.length > 0 ? (
              filteredCities.map((city) => {
                const isSelected = selectedCity?.id === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => {
                      onSelectCity(city);
                      setIsOpen(false);
                      setSearchQuery('');
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-mono flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-cyan-950/60 border border-cyan-500/40 text-white'
                        : 'hover:bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 truncate pr-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-xs">{city.name}</span>
                        <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 text-[9px] font-bold uppercase">
                          {city.state}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
                          • {city.category}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 truncate flex items-center gap-1">
                        <Navigation className="w-2.5 h-2.5 text-cyan-400 flex-shrink-0" />
                        {city.hubName}
                      </span>
                    </div>

                    {isSelected && (
                      <div className="p-1 rounded-full bg-cyan-500/20 text-cyan-400 flex-shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </button>
                );
              })
            ) : (
              <div className="p-6 text-center text-xs font-mono text-slate-500">
                No matching cities found for &quot;{searchQuery}&quot;
                <div className="text-[11px] text-slate-600 mt-1">
                  Try searching by state (e.g. &quot;Punjab&quot;, &quot;Telangana&quot;) or clear filter.
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CitySearchCombobox;
