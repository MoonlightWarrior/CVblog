# The moon as it stood on a date, 21:00 in Korea, as inline SVG:
#
#   {{ item.date | moon: "en" }}
#
# The elongation (0 new, 90 first quarter, 180 full, 270 last quarter) comes from the
# main terms of Meeus, Astronomical Algorithms, chapter 47. That is right to about a
# tenth of a degree, far finer than a 28 px moon can show.
require "date"

module Moon
  RAD = Math::PI / 180
  NAMES = {
    "en" => ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"],
    "ko" => %w[삭 초승달 상현달 차오르는\ 달 보름달 기우는\ 달 하현달 그믐달],
  }.freeze
  # each name reaches up to this elongation; past 353 degrees it is new moon again
  UPTO = [7, 83, 97, 173, 187, 263, 277, 353].freeze

  module_function

  def elongation(date)
    t = (DateTime.parse("#{date}T21:00:00+09:00").ajd.to_f - 2_451_545) / 36_525
    sin = ->(x) { Math.sin(x * RAD) }
    d  = (297.8501921 + 445_267.1114034 * t) % 360 # mean elongation
    ms = (357.5291092 + 35_999.0502909 * t) % 360  # anomaly of the sun
    mm = (134.9633964 + 477_198.8675055 * t) % 360 # anomaly of the moon
    f  = (93.272095 + 483_202.0175233 * t) % 360   # argument of latitude

    moon = 218.3164477 + 481_267.88123421 * t +
           6.288774 * sin.(mm) + 1.274027 * sin.(2 * d - mm) + 0.658314 * sin.(2 * d) +
           0.213618 * sin.(2 * mm) - 0.185116 * sin.(ms) - 0.114332 * sin.(2 * f) +
           0.058793 * sin.(2 * d - 2 * mm) + 0.057066 * sin.(2 * d - ms - mm) +
           0.053322 * sin.(2 * d + mm) + 0.045758 * sin.(2 * d - ms) -
           0.040923 * sin.(ms - mm) - 0.03472 * sin.(d) - 0.030383 * sin.(ms + mm)
    sun = 280.46646 + 36_000.76983 * t + 1.914602 * sin.(ms) + 0.019993 * sin.(2 * ms) - 0.00569
    (moon - sun) % 360
  end

  def illuminated(elongation)
    (1 - Math.cos(elongation * RAD)) / 2
  end

  def name(elongation, lang)
    NAMES.fetch(lang, NAMES["en"])[UPTO.index { |limit| elongation <= limit } || 0]
  end

  # The lit part of a disc of radius r round 0,0, as seen from the northern hemisphere:
  # the outer limb on the lit side, and back along the terminator, half an ellipse.
  def path(elongation, r)
    return "M0 #{-r}A#{r} #{r} 0 1 1 0 #{r}A#{r} #{r} 0 1 1 0 #{-r}Z" if illuminated(elongation) > 0.9995

    c = Math.cos(elongation * RAD) * r
    waxing = elongation <= 180
    limb = waxing ? 1 : 0
    terminator = (c > 0) == waxing ? 0 : 1
    "M0 #{-r}A#{r} #{r} 0 0 #{limb} 0 #{r}A#{format('%.3f', c.abs)} #{r} 0 0 #{terminator} 0 #{-r}Z"
  end

  module Filter
    def moon(date, lang = "en")
      e = Moon.elongation(date.respond_to?(:strftime) ? date.strftime("%Y-%m-%d") : date.to_s[0, 10])
      name = Moon.name(e, lang)
      %(<svg class="moon" viewBox="-12 -12 24 24" role="img" aria-label="#{name}"><title>#{name}</title>) +
        %(<circle r="11.5"/><path d="#{Moon.path(e, 10)}"/></svg>)
    end
  end
end

Liquid::Template.register_filter(Moon::Filter)
